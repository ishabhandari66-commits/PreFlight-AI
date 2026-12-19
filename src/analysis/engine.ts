import type {
  AffectedComponent,
  AssessmentReportData,
  CodeImpactRef,
  EvidenceRef,
  FeasibilityStatus,
  HistoricalMatch,
  RetrievedContext,
  SeverityLevel,
  SolutionOption,
} from '../shared/types';
import { rankHistoricalMatches } from '../history/matcher';
import {
  resolveConfiguredLLMProvider,
  type LLMProvider,
} from './llmProvider';
import { buildAnalysisPrompts } from './promptBuilder';
import {
  extractJsonObject,
  validateAndGroundAssessment,
} from './groundingValidator';

export interface AnalysisEngineOptions {
  llmProvider?: LLMProvider | null;
}

function classifyProblem(context: RetrievedContext): {
  category: string;
  userJourney: string;
  estimatedSeverity: SeverityLevel;
} {
  const text =
    `${context.feedback.productArea} ${context.feedback.title} ${context.feedback.description}`.toLowerCase();

  let category = `${context.feedback.productArea.toLowerCase()}-defect`;
  let userJourney = `${context.feedback.productArea} workflow`;

  if (/(payment|charge|deduct|checkout|billing|invoice|refund)/.test(text)) {
    category = 'payment-order-consistency';
    userJourney = 'Checkout → Payment Authorization/Capture → Order Persistence';
  } else if (/(login|auth|token|session|password|sso|permission|403|401)/.test(text)) {
    category = 'authentication-authorization';
    userJourney = 'User Authentication → Session Establishment → Protected Resource Access';
  } else if (/(slow|timeout|hang|loading|spinner|latency|freeze|504)/.test(text)) {
    category = 'latency-timeout-resilience';
    userJourney = `${context.feedback.productArea} → Backend Request → Response Rendering`;
  } else if (/(crash|exception|500|null|undefined|blank|fail)/.test(text)) {
    category = 'runtime-error-handling';
    userJourney = `${context.feedback.productArea} → Action Execution → State Update`;
  } else if (/(search|filter|sort|query|index)/.test(text)) {
    category = 'search-query-accuracy';
    userJourney = 'Search Query Input → Backend Query Execution → Results Display';
  }

  let estimatedSeverity: SeverityLevel = context.feedback.severity;
  if (estimatedSeverity === 'unknown') {
    if (/(payment|deduct|data loss|security|crash|cannot login|blocked)/.test(text)) {
      estimatedSeverity = 'high';
    } else if (/(slow|timeout|intermittent|error|fail)/.test(text)) {
      estimatedSeverity = 'medium';
    } else {
      estimatedSeverity = 'low';
    }
  }

  return { category, userJourney, estimatedSeverity };
}

/**
 * Deterministic, strictly evidence-grounded fallback analyzer.
 * Uses ONLY retrieved Jira, Confluence, Bitbucket, and Historical records—
 * never hallucinates file paths, dependencies, or outcomes.
 */
export function buildDeterministicGroundedAssessment(
  context: RetrievedContext,
  historicalMatches: HistoricalMatch[]
): AssessmentReportData {
  const now = new Date().toISOString();
  const { category, userJourney, estimatedSeverity } = classifyProblem(context);

  const jiraAvailable = context.jira.status.availability === 'available';
  const confluenceAvailable = context.confluence.status.availability === 'available';
  const bitbucketAvailable = context.bitbucket.status.availability === 'available';
  const hasBitbucketFiles = bitbucketAvailable && context.bitbucket.files.length > 0;
  const hasConfluenceDocs = confluenceAvailable && context.confluence.pages.length > 0;
  const hasHumanHistory = historicalMatches.some(
    (h) => h.provenanceType === 'human-confirmed'
  );

  // ---- Feasibility Rubric ----
  const missingEvidence: string[] = [];
  const assumptions: string[] = [];
  const openQuestions: string[] = [];

  if (!bitbucketAvailable) {
    missingEvidence.push(
      context.bitbucket.status.reason ||
        'Bitbucket Cloud source repository was unavailable; exact files and call graphs are unverified.'
    );
    openQuestions.push(
      'Inspect the source repository to identify exact files, call paths, and transaction boundaries (Bitbucket was unavailable).'
    );
  } else if (!hasBitbucketFiles) {
    missingEvidence.push(
      'Bitbucket repository was reachable, but code search returned no matching source files for this query.'
    );
    openQuestions.push(
      'Locate the exact modules handling this workflow in Bitbucket manually.'
    );
  }

  if (!confluenceAvailable) {
    missingEvidence.push(
      context.confluence.status.reason ||
        'Confluence Cloud was unavailable; architecture docs, ADRs, and runbooks could not be verified.'
    );
    openQuestions.push(
      'Check architecture decision records (ADRs) and service runbooks for operational constraints.'
    );
  }

  if (context.feedback.stepsToReproduce.length === 0) {
    missingEvidence.push('Customer did not supply explicit reproduction steps.');
    openQuestions.push('Confirm reliable reproduction steps and environment/browser details.');
  }

  let feasibilityStatus: FeasibilityStatus = 'possibly_solvable';
  let feasibilityReason = '';

  if (hasBitbucketFiles && (hasConfluenceDocs || hasHumanHistory)) {
    feasibilityStatus = 'solvable';
    feasibilityReason = `Direct repository files (${context.bitbucket.files.length}) and supporting architecture/historical context were retrieved for "${context.feedback.productArea}", establishing a clear investigation path.`;
  } else if (hasBitbucketFiles || hasConfluenceDocs || hasHumanHistory) {
    feasibilityStatus = 'possibly_solvable';
    feasibilityReason =
      'Problem symptoms and partial technical context are available, but some repository or documentation sources were incomplete and require developer verification before coding.';
  } else if (context.feedback.description.trim().length < 25) {
    feasibilityStatus = 'insufficient_information';
    feasibilityReason =
      'Customer report lacks reproduction details and neither Confluence docs nor Bitbucket source files were available to verify affected modules.';
  } else {
    feasibilityStatus = 'possibly_solvable';
    feasibilityReason =
      'The reported failure pattern is actionable, but Confluence/Bitbucket context was unavailable so affected files and side-effect boundaries remain hypotheses until verified.';
  }

  assumptions.push(
    `Issue originates within or downstream of the "${context.feedback.productArea}" subsystem.`
  );
  if (category === 'payment-order-consistency') {
    assumptions.push(
      'Payment capture/gateway call and order persistence execute as separate operations that can diverge under timeouts or retries.'
    );
    openQuestions.push(
      'Confirm whether idempotency keys and state reconciliation are already enforced across payment and order creation.'
    );
  } else {
    openQuestions.push(
      'Verify error logs, monitoring metrics, and feature flags for recent changes affecting this workflow.'
    );
  }

  // ---- Affected Architecture (Separate Verified vs Hypotheses) ----
  const affectedComponents: AffectedComponent[] = [];

  for (const file of context.bitbucket.files.slice(0, 4)) {
    affectedComponents.push({
      name: `${file.path} (${file.repository}@${file.branch})`,
      layer: file.path.includes('controller') || file.path.includes('route')
        ? 'api'
        : file.path.includes('ui') || file.path.endsWith('.tsx')
        ? 'ui'
        : 'service',
      confidence: 'Confirmed',
      verified: true,
      evidence: `Retrieved directly from Bitbucket Cloud (${file.branch}${file.commitSha ? `@${file.commitSha}` : ''}).`,
      sourceUrl: file.url,
    });
  }

  for (const page of context.confluence.pages.slice(0, 2)) {
    affectedComponents.push({
      name: `Documented Architecture: ${page.title}`,
      layer: 'boundary',
      confidence: 'Confirmed',
      verified: true,
      evidence: `Referenced in Confluence space ${page.spaceKey ?? 'N/A'}: ${page.excerpt.slice(0, 140)}`,
      sourceUrl: page.url,
    });
  }

  if (affectedComponents.length === 0) {
    affectedComponents.push({
      name: `${context.feedback.productArea} service & state boundary (Hypothesis)`,
      layer: 'service',
      confidence: 'Likely',
      verified: false,
      evidence:
        'Inferred from customer feedback productArea and symptoms; Bitbucket/Confluence evidence was unavailable.',
    });
  }

  // ---- Verified Code Impact (NEVER invent file paths!) ----
  const verifiedFilePaths = context.bitbucket.files.map((f) => f.path);
  const codeImpactDetails: CodeImpactRef[] = context.bitbucket.files.slice(0, 4).map((f) => ({
    path: f.path,
    functions: [],
    branch: f.branch,
    commitSha: f.commitSha,
    sourceUrl: f.url,
    confidence: 'Confirmed',
    reason: `Matched in Bitbucket repository ${f.repository} for "${context.feedback.productArea}" context.`,
  }));

  // ---- Evidence Collection ----
  const topEvidence: EvidenceRef[] = [
    {
      label: `Original customer feedback (${context.feedback.feedbackId})`,
      confidence: 'Confirmed',
      sourceType: 'feedback',
    },
  ];
  if (jiraAvailable && context.jira.relatedIssues.length > 0) {
    topEvidence.push({
      label: `${context.jira.relatedIssues.length} related Jira issue(s) retrieved (e.g., ${context.jira.relatedIssues[0].key})`,
      confidence: 'Confirmed',
      sourceType: 'jira',
      url: context.jira.relatedIssues[0].url,
    });
  }
  for (const page of context.confluence.pages.slice(0, 2)) {
    topEvidence.push({
      label: `Confluence: ${page.title}`,
      confidence: 'Confirmed',
      sourceType: 'confluence',
      url: page.url,
    });
  }
  for (const file of context.bitbucket.files.slice(0, 2)) {
    topEvidence.push({
      label: `Bitbucket: ${file.path} (${file.branch}${file.commitSha ? `@${file.commitSha}` : ''})`,
      confidence: 'Confirmed',
      sourceType: 'bitbucket',
      url: file.url,
    });
  }
  for (const match of historicalMatches.slice(0, 2)) {
    topEvidence.push({
      label: `Historical ${match.issueKey}: ${match.outcome} (${match.provenanceType})`,
      confidence: match.provenanceType === 'human-confirmed' ? 'Confirmed' : 'Likely',
      sourceType: 'history',
      url: match.issueUrl,
    });
  }

  // Check if prior history warns about a partial/failed naive approach
  const priorWarning = historicalMatches.find(
    (m) => m.outcome === 'Failed' || m.outcome === 'Partially successful' || m.outcome === 'Reverted'
  );

  // ---- Candidate Solutions (Multiple plausible options compared on risk/reversibility) ----
  const isPaymentLike = category === 'payment-order-consistency';
  const option1: SolutionOption = {
    id: 'option-1',
    title: isPaymentLike
      ? 'Idempotency Validation & State Reconciliation Guard'
      : `Defensive Root-Cause Fix with State Validation in ${context.feedback.productArea}`,
    description: isPaymentLike
      ? 'Enforce a deterministic idempotency key on checkout/payment submission, persist pending order state prior to external gateway calls, and reconcile state safely on timeout or retry.'
      : `Add deterministic input/state validation and idempotent error-recovery handling around the failing "${context.feedback.productArea}" operation, gated behind a reversible feature flag.`,
    howItWorks: isPaymentLike
      ? 'Record a pending transaction keyed by idempotencyKey before charging, update state atomically upon confirmation, and return the existing order on duplicate retries instead of re-charging.'
      : 'Guard the critical boundary with explicit state checks, structured error propagation, and clean rollback on partial failure.',
    benefits: [
      'Addresses underlying consistency/failure cause rather than masking symptoms',
      'Minimizes duplicate-action and partial-state regressions',
      'Reversible via feature flag or isolated rollback',
    ],
    prerequisites: [
      bitbucketAvailable
        ? 'Confirm exact entry point and transaction scope in retrieved Bitbucket files'
        : 'Locate and inspect target service module in source control before editing',
      'Verify existing unit & integration test harness for the affected component',
    ],
    tradeOffs: [
      'Requires moderate implementation effort and targeted integration/DB verification',
      'Needs careful validation of existing API contracts for backward compatibility',
    ],
    requiredChanges: [
      'Add validation/idempotency check at the request orchestration boundary',
      'Handle timeout and partial-failure states deterministically with clear user feedback',
      'Emit structured correlation logs (redacted of PII/secrets)',
    ],
    affectedFiles: verifiedFilePaths.slice(0, 3),
    codeImpactDetails: codeImpactDetails.slice(0, 3),
    dependencies: isPaymentLike
      ? ['payment-gateway-interface (verify)', 'order-persistence-layer (verify)']
      : [`${context.feedback.productArea}-service-boundary (verify)`],
    risks: [
      'Strict validation keys or state transitions could reject edge-case valid retries if scoped too broadly',
      'Downstream consumers expecting legacy error shapes must remain backward compatible',
    ],
    detailedRisks: [
      {
        category: 'data_consistency',
        description: 'Improper state transition or key scoping could leave records stuck in pending state.',
        severity: 'medium',
        mitigation: 'Add timeout/expiry recovery and database uniqueness tests.',
      },
      {
        category: 'api_contract',
        description: 'New headers or error codes must remain backward compatible with existing clients.',
        severity: 'low',
        mitigation: 'Default safely when optional headers are absent.',
      },
    ],
    effort: 'medium',
    blastRadius: 'medium',
    regressionRisk: 'low',
    reversibility: 'high',
    tests: [
      'Unit test: idempotent duplicate request handling returns consistent result without side effects',
      'Integration test: simulated downstream timeout/failure preserves consistent persisted state',
      'Regression test: happy-path customer journey completes without latency degradation',
      'API / E2E test: error surface displays actionable recovery state instead of hanging indefinitely',
    ],
    validationPlan: [
      { type: 'unit', description: 'Verify duplicate/retry invocations produce deterministic idempotent outcomes' },
      { type: 'integration', description: 'Simulate downstream timeout and assert consistent recovery state' },
      { type: 'regression', description: 'Execute existing critical-path suite for the affected product area' },
      { type: 'api', description: 'Validate backward compatibility of request/response payloads' },
      { type: 'database', description: 'Test concurrent writes and uniqueness constraints under load' },
      { type: 'e2e', description: 'Reproduce customer scenario under throttled network conditions' },
    ],
    evidence: [
      ...topEvidence.slice(0, 3),
      ...(priorWarning
        ? [
            {
              label: `Informed by ${priorWarning.issueKey} (${priorWarning.outcome}): avoid surface-only workarounds`,
              confidence:
                priorWarning.provenanceType === 'human-confirmed'
                  ? ('Confirmed' as const)
                  : ('Likely' as const),
              sourceType: 'history' as const,
              url: priorWarning.issueUrl,
            },
          ]
        : []),
    ],
  };

  const option2: SolutionOption = {
    id: 'option-2',
    title: isPaymentLike
      ? 'Client Timeout Extension & UI Retry Surface Only'
      : 'Targeted Client-Side Mitigation & Telemetry Instrumentation',
    description: isPaymentLike
      ? 'Increase frontend request timeouts and improve error messaging without modifying backend payment/order state orchestration.'
      : `Add defensive error handling, retry UX, and diagnostic logging at the client/entry boundary of "${context.feedback.productArea}" before altering core backend logic.`,
    howItWorks:
      'Adjust client timeout thresholds, catch unhandled rejections cleanly, and emit correlation IDs to telemetry so engineers can observe failures without changing backend persistence.',
    benefits: [
      'Low implementation effort and small blast radius',
      'Fast to ship and trivial to revert',
      'Improves observability when root cause is not yet 100% reproduced',
    ],
    prerequisites: ['Access to frontend/client error boundary and telemetry pipeline'],
    tradeOffs: [
      'Does NOT resolve underlying backend state inconsistency or race conditions',
      priorWarning
        ? `Prior issue ${priorWarning.issueKey} (${priorWarning.outcome}) showed surface-only timeout/retry tweaks can leave regressions unresolved`
        : 'Risk of recurring customer impact if backend root cause persists',
    ],
    requiredChanges: [
      'Update client timeout/error state handling and add structured telemetry events',
    ],
    affectedFiles: verifiedFilePaths.slice(0, 1),
    codeImpactDetails: codeImpactDetails.slice(0, 1),
    dependencies: [`${context.feedback.productArea}-client-layer (verify)`],
    risks: [
      'Masking backend failure can allow duplicate requests or silent state drift to continue',
      'Users may experience longer waits before seeing actionable feedback',
    ],
    detailedRisks: [
      {
        category: 'regression',
        description: 'Client-side auto-retry without backend idempotency can amplify duplicate side effects.',
        severity: 'high',
        mitigation: 'Do not enable blind automatic retries for non-idempotent mutations.',
      },
      {
        category: 'performance',
        description: 'Longer client timeouts keep connections and UI loading states open longer.',
        severity: 'medium',
      },
    ],
    effort: 'low',
    blastRadius: 'low',
    regressionRisk: 'high',
    reversibility: 'high',
    tests: [
      'Unit test: timeout and error-boundary UI transitions cleanly out of loading state',
      'E2E test: slow-network simulation shows clear error and prevents double submission',
    ],
    validationPlan: [
      { type: 'unit', description: 'Verify loading spinner clears and button disables during in-flight request' },
      { type: 'regression', description: 'Confirm normal fast-path submission behavior is unchanged' },
      { type: 'e2e', description: 'Verify behavior under simulated 504/timeout responses' },
    ],
    evidence: [
      {
        label: hasBitbucketFiles
          ? 'Estimated lower-effort mitigation from retrieved context'
          : 'Estimated mitigation based on feedback symptoms (Bitbucket unavailable)',
        confidence: hasBitbucketFiles ? 'Likely' : 'Unknown',
        sourceType: 'inference',
      },
    ],
  };

  const option3: SolutionOption = {
    id: 'option-3',
    title: 'Diagnostic Spike & Controlled Instrumentation First',
    description:
      'Defer code modification until targeted logging, trace correlation, and repository inspection confirm the exact failure path in staging/production telemetry.',
    howItWorks:
      'Run a time-boxed engineering investigation checking logs, traces, and repository call paths, then promote either Option 1 or a narrowed fix once root cause is Confirmed.',
    benefits: [
      'Zero risk of introducing regressions based on unverified assumptions',
      'Converts Unknowns into Confirmed evidence before code changes',
    ],
    prerequisites: ['Access to production/staging logs and source repository'],
    tradeOffs: [
      'Delays customer-facing remediation while diagnostics are gathered',
    ],
    requiredChanges: ['No immediate production code changes; diagnostic investigation only'],
    affectedFiles: [],
    codeImpactDetails: [],
    dependencies: ['Observability / logging access'],
    risks: ['Customer issue remains unmitigated during investigation window'],
    detailedRisks: [
      {
        category: 'downstream',
        description: 'Continued customer impact if severity is high and investigation stretches.',
        severity: estimatedSeverity === 'high' || estimatedSeverity === 'critical' ? 'high' : 'low',
      },
    ],
    effort: 'low',
    blastRadius: 'low',
    regressionRisk: 'low',
    reversibility: 'high',
    tests: ['Verification reproduction test in staging environment'],
    validationPlan: [
      { type: 'integration', description: 'Reproduce failure in staging with trace logging enabled' },
    ],
    evidence: [
      {
        label:
          missingEvidence.length > 0
            ? `${missingEvidence.length} evidence gap(s) identified during retrieval`
            : 'Available as zero-risk fallback if assumptions fail verification',
        confidence: 'Confirmed',
        sourceType: 'inference',
      },
    ],
  };

  const recommendedOptionId =
    feasibilityStatus === 'insufficient_information' ? 'option-3' : 'option-1';

  const recommendationRationale =
    recommendedOptionId === 'option-3'
      ? 'Available context does not yet confirm the affected modules or reproduction path. Running a short diagnostic spike (Option 3) avoids speculative changes and establishes Confirmed evidence before altering production code.'
      : `Option 1 provides the strongest balance between solving the root "${category}" problem and minimizing avoidable regression risk. ${
          priorWarning
            ? `Prior human-confirmed history (${priorWarning.issueKey}, outcome: ${priorWarning.outcome}) indicates surface-level mitigation alone (Option 2) risks recurring regressions.`
            : 'Unlike Option 2, it addresses underlying state consistency while remaining highly reversible.'
        }`;

  const feasibility = {
    status: feasibilityStatus,
    reason: feasibilityReason,
    assumptions,
    unknowns: Array.from(new Set(openQuestions)),
    missingEvidence,
  };

  return {
    issueKey: context.issueKey,
    status: 'assessment_ready',
    correlationId: context.correlationId,
    providerUsed: 'deterministic-grounded',
    generatedAt: now,
    feasibility,
    affectedComponents,
    problem: {
      summary: `Customer reported "${context.feedback.title}" in ${context.feedback.productArea}: ${context.feedback.description.slice(0, 320)}`,
      affectedUserJourney: userJourney,
      category,
      severity: estimatedSeverity,
      reproductionDetails: context.feedback.stepsToReproduce,
      feasibility,
      affectedComponents,
      unknowns: Array.from(new Set(openQuestions)),
    },
    solutions: [option1, option2, option3],
    historicalMatches,
    recommendation: {
      optionId: recommendedOptionId,
      rationale: recommendationRationale,
      comparisonMatrix: [
        {
          optionId: 'option-1',
          problemFit: 'high',
          evidenceStrength: hasBitbucketFiles ? 'Confirmed' : 'Likely',
          effort: 'medium',
          codeImpact: 'medium',
          blastRadius: 'medium',
          regressionRisk: 'low',
          reversibility: 'high',
        },
        {
          optionId: 'option-2',
          problemFit: 'low',
          evidenceStrength: hasBitbucketFiles ? 'Likely' : 'Unknown',
          effort: 'low',
          codeImpact: 'low',
          blastRadius: 'low',
          regressionRisk: 'high',
          reversibility: 'high',
        },
        {
          optionId: 'option-3',
          problemFit: 'medium',
          evidenceStrength: 'Confirmed',
          effort: 'low',
          codeImpact: 'low',
          blastRadius: 'low',
          regressionRisk: 'low',
          reversibility: 'high',
        },
      ],
      caveat:
        'This recommendation reflects the strongest available evidence and lowest estimated avoidable risk, not mathematical certainty. Developer review and pre-merge validation tests remain mandatory.',
      evidence: topEvidence.slice(0, 4),
    },
    evidence: topEvidence,
    openQuestions: Array.from(new Set(openQuestions)),
  };
}

/**
 * Canonical Phase 3 entry point: analyseFeedback(context)
 * 1. Ranks historical matches from Custom Entity Store + Jira history
 * 2. Calls configured LLM provider (if configured) with privacy-redacted bounded prompts
 * 3. Validates & grounds output (strips hallucinated paths, enforces Zod schema & confidence labels)
 * 4. Safely falls back to deterministic evidence-grounded assessment if LLM is unconfigured or fails
 */
export async function analyseFeedback(
  context: RetrievedContext,
  options?: AnalysisEngineOptions
): Promise<AssessmentReportData> {
  const historicalMatches = rankHistoricalMatches(
    context.issueKey,
    context.feedback,
    context.historicalRecords,
    context.jira.relatedIssues,
    5
  );

  const provider =
    options?.llmProvider !== undefined
      ? options.llmProvider
      : resolveConfiguredLLMProvider();

  if (provider) {
    try {
      const { systemPrompt, userPrompt } = buildAnalysisPrompts(
        context,
        historicalMatches
      );
      const completion = await provider.completeJson(systemPrompt, userPrompt);
      const rawJson = extractJsonObject(completion.text);
      return validateAndGroundAssessment(
        rawJson,
        context,
        historicalMatches,
        completion.providerName
      );
    } catch (error) {
      console.warn(
        `[${context.correlationId}] LLM provider "${provider.name}" failed or produced invalid JSON; falling back to deterministic grounded assessment:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  return buildDeterministicGroundedAssessment(context, historicalMatches);
}
