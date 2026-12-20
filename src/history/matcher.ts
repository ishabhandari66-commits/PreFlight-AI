import type {
  AssessmentReportData,
  CustomerFeedbackPayload,
  HistoricalIssueRecord,
  HistoricalMatch,
  JiraContextIssue,
  OutcomeRecordPayload,
} from '../shared/types';
import { HistoricalIssueRecordSchema } from '../shared/types';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'after',
  'before', 'into', 'have', 'been', 'will', 'does', 'not', 'but', 'then',
  'they', 'their', 'what', 'which', 'while', 'about', 'there', 'would',
  'could', 'should', 'some', 'more', 'very', 'only', 'also', 'just',
]);

export function tokenize(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s/_-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
    )
  );
}

export function buildProblemFingerprint(
  feedback: CustomerFeedbackPayload,
  affectedComponents: string[] = []
): HistoricalIssueRecord['fingerprint'] {
  const combined = `${feedback.productArea} ${feedback.title} ${feedback.description}`;
  const tokens = tokenize(combined);

  // Extract error-code-like tokens (e.g. HTTP 504, ERR_TIMEOUT, GATEWAY_TIMEOUT)
  const errorMatches =
    `${feedback.description} ${feedback.additionalContext ?? ''}`.match(
      /\b([A-Z][A-Z0-9_]{3,}|HTTP\s*\d{3}|5\d{2}|4\d{2})\b/g
    ) ?? [];

  const symptoms = [
    feedback.title.trim(),
    ...feedback.stepsToReproduce.slice(0, 3),
  ].filter(Boolean);

  return {
    normalisedSummary: tokens.slice(0, 24).join(' '),
    symptoms,
    affectedComponents: Array.from(new Set(affectedComponents)),
    errorText: Array.from(new Set(errorMatches)).join(', '),
    tags: Array.from(
      new Set([feedback.productArea.toLowerCase(), ...tokens.slice(0, 10)])
    ),
  };
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let overlap = 0;
  for (const item of setA) {
    if (setB.has(item)) overlap += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : overlap / union;
}

/**
 * Ranks historical engineering records + related Jira issues against the incoming problem.
 * - Explains *why* each historical item matched
 * - Explicitly prefers human-confirmed implementation outcomes over AI-inferred summaries
 * - Excludes the current issue key from matching itself
 */
export function rankHistoricalMatches(
  currentIssueKey: string,
  feedback: CustomerFeedbackPayload,
  storedRecords: HistoricalIssueRecord[],
  relatedJiraIssues: JiraContextIssue[] = [],
  maxResults = 5
): HistoricalMatch[] {
  const queryTokens = tokenize(
    `${feedback.productArea} ${feedback.title} ${feedback.description} ${feedback.stepsToReproduce.join(' ')}`
  );
  const queryArea = feedback.productArea.toLowerCase();

  const matches: Array<{ match: HistoricalMatch; rankScore: number }> = [];
  const seenKeys = new Set<string>([currentIssueKey.toUpperCase()]);

  // 1. Score persisted HistoricalIssueRecords from Forge Custom Entity Store
  for (const record of storedRecords) {
    if (seenKeys.has(record.issueKey.toUpperCase())) continue;

    const recordTokens = tokenize(
      [
        record.title,
        record.productArea,
        record.problemCategory,
        record.fingerprint.normalisedSummary,
        record.fingerprint.symptoms.join(' '),
        record.fingerprint.tags.join(' '),
        record.fingerprint.errorText,
        record.outcome.summary,
      ].join(' ')
    );

    const tokenSim = jaccardSimilarity(queryTokens, recordTokens);
    const sameArea = record.productArea.toLowerCase() === queryArea;
    const sharedKeywords = queryTokens.filter((t) => recordTokens.includes(t)).slice(0, 5);

    const baseScore = tokenSim * 0.75 + (sameArea ? 0.25 : 0);
    if (baseScore < 0.08 && !sameArea) continue;

    // Prefer human-confirmed recorded implementation outcomes over AI-inferred summaries
    const provenanceBoost = record.provenance.provenanceType === 'human-confirmed' ? 0.15 : 0;
    const verifiedOutcomeBoost =
      record.outcome.status !== 'Unknown' && record.outcome.status !== 'Not attempted' ? 0.08 : 0;

    const reasons: string[] = [];
    if (sameArea) reasons.push(`same product area (${record.productArea})`);
    if (sharedKeywords.length > 0) {
      reasons.push(`matching symptoms/keywords: ${sharedKeywords.join(', ')}`);
    }
    if (record.provenance.provenanceType === 'human-confirmed') {
      reasons.push(`human-confirmed outcome (${record.outcome.status})`);
    }

    const sideEffects: string[] = [
      ...record.sideEffects.regressions,
      ...record.sideEffects.incidents,
    ];
    if (
      record.sideEffects.dataIssues &&
      record.sideEffects.dataIssues !== 'None reported'
    ) {
      sideEffects.push(`Data: ${record.sideEffects.dataIssues}`);
    }

    seenKeys.add(record.issueKey.toUpperCase());
    matches.push({
      rankScore: Math.min(1, baseScore + provenanceBoost + verifiedOutcomeBoost),
      match: {
        recordId: record.recordId,
        issueKey: record.issueKey,
        title: record.title,
        outcome: record.outcome.status,
        attemptedApproach: record.attemptedSolution.approach,
        matchReason:
          reasons.length > 0
            ? `Matched on ${reasons.join('; ')}.`
            : 'Matched via historical repository metadata.',
        similarityScore: Number(Math.min(1, baseScore).toFixed(2)),
        summary: record.outcome.summary,
        changedFiles: record.attemptedSolution.changedFiles,
        sideEffects,
        validationResults: record.validation.results,
        provenanceType: record.provenance.provenanceType,
        issueUrl: record.issueUrl,
        prUrl: record.attemptedSolution.prUrl,
        recordedAt: record.outcome.recordedAt,
      },
    });
  }

  // 2. Supplement with related Jira issues retrieved via JQL that don't yet have a custom entity record
  for (const jiraIssue of relatedJiraIssues) {
    if (seenKeys.has(jiraIssue.key.toUpperCase())) continue;
    const issueTokens = tokenize(
      `${jiraIssue.summary} ${jiraIssue.descriptionSnippet ?? ''} ${jiraIssue.labels.join(' ')} ${jiraIssue.components.join(' ')}`
    );
    const tokenSim = jaccardSimilarity(queryTokens, issueTokens);
    const shared = queryTokens.filter((t) => issueTokens.includes(t)).slice(0, 4);
    if (tokenSim < 0.05 && shared.length === 0) continue;

    seenKeys.add(jiraIssue.key.toUpperCase());
    const inferredOutcome =
      jiraIssue.resolution && jiraIssue.resolution.toLowerCase().includes('done')
        ? 'Unknown'
        : 'Unknown';

    matches.push({
      rankScore: Math.min(0.65, tokenSim * 0.7),
      match: {
        issueKey: jiraIssue.key,
        title: jiraIssue.summary,
        outcome: inferredOutcome,
        matchReason:
          shared.length > 0
            ? `Related Jira issue matching keywords: ${shared.join(', ')} (status: ${jiraIssue.status}).`
            : `Related Jira issue retrieved via project JQL (status: ${jiraIssue.status}).`,
        similarityScore: Number(Math.min(1, tokenSim).toFixed(2)),
        summary:
          jiraIssue.descriptionSnippet ||
          `Jira issue in status "${jiraIssue.status}". No human-recorded PreFlight outcome logged yet.`,
        changedFiles: [],
        sideEffects: [],
        provenanceType: 'ai-inferred',
        issueUrl: jiraIssue.url,
        recordedAt: jiraIssue.updatedAt ?? new Date().toISOString(),
      },
    });
  }

  return matches
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, maxResults)
    .map((m) => m.match);
}

/**
 * Builds a complete 7-section HistoricalIssueRecord from a developer's recorded outcome (Step 9).
 */
export function buildHistoricalRecordFromOutcome(params: {
  issueKey: string;
  issueId: string;
  feedback: CustomerFeedbackPayload;
  assessment?: AssessmentReportData;
  selectedOptionId?: string;
  payload: OutcomeRecordPayload;
  recordedBy: string;
  siteBaseUrl?: string;
}): HistoricalIssueRecord {
  const now = new Date().toISOString();
  const selectedSolution = params.assessment?.solutions.find(
    (s) => s.id === params.selectedOptionId
  );
  const affectedComponentNames = (params.assessment?.affectedComponents ?? []).map(
    (c) => c.name
  );
  const base = (params.siteBaseUrl || process.env.JIRA_SITE_URL || '').replace(/\/$/, '');

  const record: HistoricalIssueRecord = {
    recordId: `hist-${params.issueKey}`,
    issueKey: params.issueKey,
    issueId: params.issueId,
    title: params.feedback.title,
    productArea: params.feedback.productArea,
    problemCategory: params.assessment?.problem.category ?? params.feedback.productArea,
    createdAt: params.feedback.createdAt ?? now,
    updatedAt: now,
    issueUrl: base ? `${base}/browse/${params.issueKey}` : undefined,
    fingerprint: buildProblemFingerprint(params.feedback, affectedComponentNames),
    attemptedSolution: {
      selectedOptionId: params.selectedOptionId,
      approach:
        params.payload.selectedApproach ||
        selectedSolution?.title ||
        selectedSolution?.description ||
        'Developer-implemented fix',
      implementationNotes: params.payload.actualChanges || params.payload.summary,
      prUrl: params.payload.prUrl || undefined,
      changedFiles: params.payload.changedFiles ?? [],
      responsibleParty: params.recordedBy,
    },
    outcome: {
      status: params.payload.outcome,
      summary: params.payload.summary,
      evidence: params.payload.testResults || params.payload.summary,
      recordedAt: now,
    },
    sideEffects: {
      regressions: params.payload.regressions ?? [],
      incidents: [],
      performanceChanges: params.payload.sideEffects || 'None reported',
      dataIssues: 'None reported',
      dependentComponents: affectedComponentNames,
    },
    validation: {
      testsExecuted: params.payload.testsExecuted ?? [],
      results: params.payload.testResults || 'Recorded by developer',
      environment: params.payload.environment || 'Unspecified',
      releaseRollbackNotes: params.payload.rollbackNotes || '',
    },
    provenance: {
      recordedBy: params.recordedBy,
      recordedAt: now,
      sourceRefs: [params.issueKey, ...(params.payload.prUrl ? [params.payload.prUrl] : [])],
      provenanceType: 'human-confirmed',
      verified: true,
      corrections: [],
    },
  };

  return HistoricalIssueRecordSchema.parse(record);
}
