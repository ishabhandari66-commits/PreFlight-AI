import type { HistoricalMatch, RetrievedContext } from '../shared/types';
import { sanitizeForPrompt } from '../shared/privacy';

/**
 * Constructs bounded, privacy-redacted system & user prompts for PreFlight AI.
 * Strictly enforces:
 * - Zero fabricated file paths, dependencies, historical outcomes, or test results
 * - Explicit Confirmed / Likely / Unknown confidence labeling
 * - Minimum-risk recommendation principle
 * - Strict JSON output matching AssessmentReportDataSchema
 */
export function buildAnalysisPrompts(
  context: RetrievedContext,
  historicalMatches: HistoricalMatch[]
): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = `You are PreFlight AI, a senior engineering readiness and decision-support analyst inside Jira.
Your core principle: "Recommend the solution that addresses the current problem while introducing the least justified risk to the existing system."

STRICT RULES:
1. You are a decision-support system, NOT an autonomous coding/merging agent.
2. NEVER hallucinate or invent repository file paths, function names, dependencies, historical outcomes, or test results.
3. Only list file paths in affectedFiles/codeImpactDetails if they appear verbatim in the provided BITBUCKET REPOSITORY CONTEXT or HISTORICAL MATCHES. If Bitbucket is unavailable, affectedFiles MUST be [] and you must explicitly note incomplete repository access in feasibility.missingEvidence and openQuestions.
4. Classify EVERY finding with confidence: "Confirmed" (directly in retrieved code/docs/history), "Likely" (supported by clues but unverified), or "Unknown" (not established by sources).
5. Propose at least 2 distinct plausible candidate solutions and compare them on problem fit, evidence strength, effort, code impact, blast radius, regression risk, and reversibility.
6. Never claim mathematical certainty in the recommendation.
7. Output ONLY valid JSON conforming strictly to the requested schema.`;

  const boundedContext = {
    issueKey: context.issueKey,
    productArea: sanitizeForPrompt(context.feedback.productArea, 100),
    title: sanitizeForPrompt(context.feedback.title, 200),
    description: sanitizeForPrompt(context.feedback.description, 2000),
    stepsToReproduce: context.feedback.stepsToReproduce
      .slice(0, 10)
      .map((s) => sanitizeForPrompt(s, 300)),
    reportedSeverity: context.feedback.severity,
    additionalContext: context.feedback.additionalContext
      ? sanitizeForPrompt(context.feedback.additionalContext, 800)
      : undefined,
    sourcesAvailability: {
      jira: context.jira.status,
      confluence: context.confluence.status,
      bitbucket: context.bitbucket.status,
    },
    jiraRelatedIssues: context.jira.relatedIssues.slice(0, 6).map((i) => ({
      key: i.key,
      summary: sanitizeForPrompt(i.summary, 160),
      status: i.status,
      components: i.components,
      labels: i.labels,
      snippet: i.descriptionSnippet ? sanitizeForPrompt(i.descriptionSnippet, 220) : undefined,
      url: i.url,
    })),
    confluencePages: context.confluence.pages.slice(0, 4).map((p) => ({
      title: sanitizeForPrompt(p.title, 160),
      spaceKey: p.spaceKey,
      excerpt: sanitizeForPrompt(p.excerpt, 400),
      url: p.url,
    })),
    bitbucketContext: {
      available: context.bitbucket.status.availability === 'available',
      repository: context.bitbucket.repository,
      branch: context.bitbucket.branch,
      commitSha: context.bitbucket.commitSha,
      files: context.bitbucket.files.slice(0, 5).map((f) => ({
        path: f.path,
        snippet: sanitizeForPrompt(f.snippet, 600),
        url: f.url,
      })),
      pullRequests: context.bitbucket.pullRequests.slice(0, 4).map((pr) => ({
        id: pr.id,
        title: sanitizeForPrompt(pr.title, 140),
        state: pr.state,
        changedFiles: pr.changedFiles,
        url: pr.url,
      })),
    },
    historicalMatches: historicalMatches.slice(0, 4),
  };

  const userPrompt = `Analyse the following customer problem and retrieved engineering context, and return ONLY a single JSON object matching this shape:
{
  "issueKey": "${context.issueKey}",
  "status": "assessment_ready",
  "problem": {
    "summary": "string",
    "affectedUserJourney": "string",
    "category": "string",
    "severity": "low|medium|high|critical|unknown",
    "reproductionDetails": ["string"],
    "feasibility": {
      "status": "solvable|possibly_solvable|insufficient_information|not_currently_feasible",
      "reason": "string",
      "assumptions": ["string"],
      "unknowns": ["string"],
      "missingEvidence": ["string"]
    },
    "affectedComponents": [
      { "name": "string", "layer": "service|api|datastore|module|boundary|ui", "confidence": "Confirmed|Likely|Unknown", "verified": true, "evidence": "string", "sourceUrl": "optional string" }
    ],
    "unknowns": ["string"]
  },
  "feasibility": { "...same as problem.feasibility..." },
  "affectedComponents": [ "...same as problem.affectedComponents..." ],
  "solutions": [
    {
      "id": "option-1",
      "title": "string",
      "description": "string",
      "howItWorks": "string",
      "benefits": ["string"],
      "prerequisites": ["string"],
      "tradeOffs": ["string"],
      "requiredChanges": ["string"],
      "affectedFiles": ["ONLY verbatim paths from bitbucketContext.files or historicalMatches"],
      "codeImpactDetails": [
        { "path": "verbatim path", "functions": [], "branch": "optional", "commitSha": "optional", "sourceUrl": "optional", "confidence": "Confirmed|Likely|Unknown", "reason": "string" }
      ],
      "dependencies": ["string"],
      "risks": ["string"],
      "detailedRisks": [
        { "category": "regression|data_consistency|api_contract|security|performance|downstream", "description": "string", "severity": "low|medium|high", "mitigation": "optional string" }
      ],
      "effort": "low|medium|high",
      "blastRadius": "low|medium|high",
      "regressionRisk": "low|medium|high",
      "reversibility": "low|medium|high",
      "tests": ["string"],
      "validationPlan": [
        { "type": "unit|integration|regression|api|database|e2e", "description": "string" }
      ],
      "evidence": [
        { "label": "string", "confidence": "Confirmed|Likely|Unknown", "sourceType": "jira|confluence|bitbucket|history|feedback|inference", "url": "optional string" }
      ]
    }
  ],
  "historicalMatches": [],
  "recommendation": {
    "optionId": "option-1",
    "rationale": "string",
    "comparisonMatrix": [
      { "optionId": "option-1", "problemFit": "low|medium|high", "evidenceStrength": "Confirmed|Likely|Unknown", "effort": "low|medium|high", "codeImpact": "low|medium|high", "blastRadius": "low|medium|high", "regressionRisk": "low|medium|high", "reversibility": "low|medium|high" }
    ],
    "caveat": "string",
    "evidence": [{ "label": "string", "confidence": "Confirmed|Likely|Unknown", "sourceType": "jira|confluence|bitbucket|history|feedback|inference" }]
  },
  "evidence": [{ "label": "string", "confidence": "Confirmed|Likely|Unknown", "sourceType": "jira|confluence|bitbucket|history|feedback|inference" }],
  "openQuestions": ["string"],
  "generatedAt": "${new Date().toISOString()}"
}

RETRIEVED CONTEXT:
${JSON.stringify(boundedContext, null, 2)}`;

  return { systemPrompt, userPrompt };
}
