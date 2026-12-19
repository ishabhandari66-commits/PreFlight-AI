import type {
  AssessmentReportData,
  HistoricalMatch,
  RetrievedContext,
} from '../shared/types';
import { AssessmentReportDataSchema } from '../shared/types';

/**
 * Extracts raw JSON from a model response (handles optional ```json fences).
 */
export function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(jsonCandidate);
}

/**
 * Collects the exact set of verified repository file paths observed in Bitbucket
 * or previously human-recorded historical records.
 * Used as a strict allowlist so AI output can NEVER hallucinate nonexistent file paths.
 */
export function collectVerifiedFilePaths(
  context: RetrievedContext,
  historicalMatches: HistoricalMatch[]
): Set<string> {
  const allowed = new Set<string>();
  for (const f of context.bitbucket.files) {
    if (f.path) allowed.add(f.path.trim());
  }
  for (const pr of context.bitbucket.pullRequests) {
    for (const p of pr.changedFiles) {
      if (p) allowed.add(p.trim());
    }
  }
  for (const h of historicalMatches) {
    for (const p of h.changedFiles) {
      if (p) allowed.add(p.trim());
    }
  }
  return allowed;
}

/**
 * Validates and grounds an AI-generated assessment against the actual RetrievedContext.
 * - Strips any hallucinated/unverified file paths
 * - Downgrades overconfident claims when Bitbucket/Confluence were unavailable
 * - Injects authoritative historical matches and source availability notes
 * - Validates final shape with AssessmentReportDataSchema (Zod)
 */
export function validateAndGroundAssessment(
  rawCandidate: unknown,
  context: RetrievedContext,
  historicalMatches: HistoricalMatch[],
  providerName: string
): AssessmentReportData {
  const parsed = AssessmentReportDataSchema.parse(rawCandidate);
  const allowedPaths = collectVerifiedFilePaths(context, historicalMatches);
  const strippedPaths: string[] = [];

  const bitbucketAvailable = context.bitbucket.status.availability === 'available';
  const confluenceAvailable = context.confluence.status.availability === 'available';

  // 1. Strip any unverified / hallucinated file paths from solutions
  const groundedSolutions = parsed.solutions.map((solution) => {
    const validFiles = solution.affectedFiles.filter((filePath) => {
      const ok = allowedPaths.has(filePath.trim());
      if (!ok) strippedPaths.push(filePath);
      return ok;
    });

    const validDetails = solution.codeImpactDetails.filter((detail) => {
      const ok = allowedPaths.has(detail.path.trim());
      if (!ok) strippedPaths.push(detail.path);
      return ok;
    });

    return {
      ...solution,
      affectedFiles: validFiles,
      codeImpactDetails: validDetails,
    };
  });

  // 2. Enforce honest feasibility & missing-evidence disclosures when sources are unavailable
  const missingEvidence = [...parsed.feasibility.missingEvidence];
  const openQuestions = [...parsed.openQuestions];

  if (!bitbucketAvailable) {
    const note =
      context.bitbucket.status.reason ||
      'Bitbucket Cloud source repository was unavailable during this analysis; exact file impact is unverified.';
    if (!missingEvidence.some((m) => m.toLowerCase().includes('bitbucket'))) {
      missingEvidence.push(note);
    }
    if (!openQuestions.some((q) => q.toLowerCase().includes('repository'))) {
      openQuestions.push(
        'Inspect the target repository manually to confirm exact affected files, functions, and dependencies (Bitbucket access was unavailable).'
      );
    }
  }

  if (!confluenceAvailable) {
    const note =
      context.confluence.status.reason ||
      'Confluence documentation was unavailable during this analysis; ADRs and runbooks were not verified.';
    if (!missingEvidence.some((m) => m.toLowerCase().includes('confluence'))) {
      missingEvidence.push(note);
    }
  }

  if (strippedPaths.length > 0) {
    openQuestions.push(
      `AI suggested ${strippedPaths.length} unverified file path(s) not present in retrieved repository context; these were removed to prevent hallucination. Confirm exact file paths in source control.`
    );
  }

  // Prevent claiming fully 'solvable' if neither Bitbucket nor Confluence was available
  let feasibilityStatus = parsed.feasibility.status;
  if (!bitbucketAvailable && feasibilityStatus === 'solvable') {
    feasibilityStatus = 'possibly_solvable';
  }

  const groundedFeasibility = {
    ...parsed.feasibility,
    status: feasibilityStatus,
    missingEvidence: Array.from(new Set(missingEvidence)),
    unknowns: Array.from(new Set([...parsed.feasibility.unknowns, ...parsed.problem.unknowns])),
  };

  // Ensure affectedComponents do not claim 'Confirmed' if Bitbucket & Confluence are both unavailable
  const groundedComponents = parsed.affectedComponents.map((comp) => {
    if (!bitbucketAvailable && !confluenceAvailable && comp.confidence === 'Confirmed') {
      return {
        ...comp,
        confidence: 'Likely' as const,
        verified: false,
      };
    }
    return comp;
  });

  // Ensure recommendation references an existing solution id
  const recommendedExists = groundedSolutions.some(
    (s) => s.id === parsed.recommendation.optionId
  );
  const finalOptionId = recommendedExists
    ? parsed.recommendation.optionId
    : groundedSolutions[0].id;

  const finalAssessment: AssessmentReportData = {
    ...parsed,
    issueKey: context.issueKey,
    status: 'assessment_ready',
    correlationId: context.correlationId,
    providerUsed: providerName,
    feasibility: groundedFeasibility,
    affectedComponents: groundedComponents,
    problem: {
      ...parsed.problem,
      feasibility: groundedFeasibility,
      affectedComponents: groundedComponents,
      unknowns: Array.from(new Set(openQuestions)),
    },
    solutions: groundedSolutions,
    historicalMatches,
    recommendation: {
      ...parsed.recommendation,
      optionId: finalOptionId,
    },
    openQuestions: Array.from(new Set(openQuestions)),
    generatedAt: new Date().toISOString(),
  };

  return AssessmentReportDataSchema.parse(finalAssessment);
}
