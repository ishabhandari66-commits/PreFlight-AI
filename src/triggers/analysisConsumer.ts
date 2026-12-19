import type {
  IssueRunState,
  RetrievedContext,
} from '../shared/types';
import {
  AssessmentReportDataSchema,
  RetrievedContextSchema,
} from '../shared/types';
import { PreFlightStore } from '../history/store';
import { JiraAdapter } from '../integrations/jiraAdapter';
import { ConfluenceAdapter } from '../integrations/confluenceAdapter';
import { BitbucketAdapter } from '../integrations/bitbucketAdapter';
import { analyseFeedback } from '../analysis/engine';
import type { LLMProvider } from '../analysis/llmProvider';
import { extractFeedbackFromJiraIssue } from '../intake/feedbackParser';
import type { AnalysisJobPayload } from './issueCreated';

export interface AnalysisConsumerDeps {
  store: PreFlightStore;
  jiraAdapter: JiraAdapter;
  confluenceAdapter: ConfluenceAdapter;
  bitbucketAdapter: BitbucketAdapter;
  llmProvider?: LLMProvider | null;
}

/**
 * Executes the complete Phase 2 -> Phase 3 -> Phase 4 pipeline for a single Jira issue:
 * 1. Marks status = analysing (preserving original feedback)
 * 2. Retrieves bounded context in parallel from Jira, Confluence, Bitbucket Cloud, and Historical Entity Store
 * 3. Runs evidence-grounded AI analysis & schema validation
 * 4. Persists validated AssessmentReportData and sets status = assessment_ready
 * 5. On any failure, marks status = analysis_failed with errorMessage and leaves retry unlocked
 */
export async function processAnalysisJob(
  job: AnalysisJobPayload,
  deps: AnalysisConsumerDeps
): Promise<IssueRunState> {
  const { issueId, issueKey, projectKey, correlationId } = job;
  const now = new Date().toISOString();

  let existingState = await deps.store.getIssueRunState(issueId);

  // Recover original feedback if missing in KVS
  let originalFeedback = existingState?.originalFeedback;
  let currentLabels: string[] = [];
  let currentComponents: string[] = [];

  try {
    const issueDetails = await deps.jiraAdapter.fetchIssue(issueId);
    currentLabels = issueDetails.fields.labels ?? [];
    currentComponents = (issueDetails.fields.components ?? [])
      .map((c) => c.name)
      .filter((n): n is string => Boolean(n));

    if (!originalFeedback) {
      originalFeedback =
        (await deps.jiraAdapter.fetchFeedbackProperty(issueKey)) ??
        extractFeedbackFromJiraIssue(issueDetails);
    }
  } catch (err) {
    if (!originalFeedback) {
      throw new Error(
        `Unable to load Jira issue ${issueKey} to preserve original feedback: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  // Transition state -> Analysing
  const analysingState: IssueRunState = {
    issueKey,
    issueId,
    feedbackId: originalFeedback.feedbackId,
    correlationId,
    status: 'analysing',
    originalFeedback,
    sourcesConsulted: {
      jira: 'checking',
      confluence: 'checking',
      bitbucket: 'checking',
    },
    decisions: existingState?.decisions ?? [],
    recordedOutcome: existingState?.recordedOutcome,
    retryCount: Math.max(existingState?.retryCount ?? 0, Math.max(0, job.attempt - 1)),
    updatedAt: now,
  };

  await deps.store.saveIssueRunState(analysingState);
  await deps.store.setAnalysisLock({
    issueId,
    issueKey,
    correlationId,
    status: 'analysing',
    startedAt: now,
    updatedAt: now,
  });

  try {
    // Phase 2 + Phase 4 candidate retrieval in parallel
    const [jiraResult, confluenceResult, bitbucketResult, historicalRecords] =
      await Promise.all([
        deps.jiraAdapter.retrieveRelatedContext(
          projectKey,
          issueKey,
          originalFeedback,
          currentLabels,
          currentComponents
        ),
        deps.confluenceAdapter.retrieveRelevantDocs(originalFeedback, 5),
        deps.bitbucketAdapter.retrieveRepositoryContext(originalFeedback),
        deps.store.queryHistoricalCandidates({
          productArea: originalFeedback.productArea,
          limit: 20,
        }),
      ]);

    const retrievedContext: RetrievedContext = RetrievedContextSchema.parse({
      correlationId,
      issueKey,
      issueId,
      projectKey,
      feedback: originalFeedback,
      jira: jiraResult,
      confluence: confluenceResult,
      bitbucket: bitbucketResult,
      historicalRecords,
      retrievedAt: new Date().toISOString(),
    });

    // Update sources consulted immediately so even mid-flight views show accurate status
    const sourcesConsulted = {
      jira: jiraResult.status.availability,
      confluence: confluenceResult.status.availability,
      bitbucket: bitbucketResult.status.availability,
    };
    const sourceDetails = {
      jira: jiraResult.status,
      confluence: confluenceResult.status,
      bitbucket: bitbucketResult.status,
    };

    // Phase 3: Run structured, evidence-grounded engineering assessment
    const rawAssessment = await analyseFeedback(retrievedContext, {
      llmProvider: deps.llmProvider,
    });
    const validatedAssessment = AssessmentReportDataSchema.parse(rawAssessment);

    // Never mark an incomplete assessment as ready
    if (
      !validatedAssessment.problem.summary ||
      validatedAssessment.solutions.length === 0 ||
      !validatedAssessment.recommendation.optionId
    ) {
      throw new Error('Generated assessment was incomplete and rejected before saving.');
    }

    const completedAt = new Date().toISOString();
    const readyState: IssueRunState = {
      ...analysingState,
      status: 'assessment_ready',
      sourcesConsulted,
      sourceDetails,
      assessment: validatedAssessment,
      errorMessage: undefined,
      updatedAt: completedAt,
    };

    await deps.store.saveIssueRunState(readyState);
    await deps.store.setAnalysisLock({
      issueId,
      issueKey,
      correlationId,
      status: 'assessment_ready',
      startedAt: now,
      updatedAt: completedAt,
    });

    return readyState;
  } catch (error) {
    const failedAt = new Date().toISOString();
    const message =
      error instanceof Error
        ? error.message
        : 'PreFlight AI encountered an unexpected analysis error.';

    console.error(`[${correlationId}] Analysis failed for ${issueKey}:`, message);

    const failedState: IssueRunState = {
      ...analysingState,
      status: 'analysis_failed',
      errorMessage: `${message} (Correlation ID: ${correlationId})`,
      updatedAt: failedAt,
    };

    await deps.store.saveIssueRunState(failedState);
    await deps.store.setAnalysisLock({
      issueId,
      issueKey,
      correlationId,
      status: 'analysis_failed',
      startedAt: now,
      updatedAt: failedAt,
    });

    return failedState;
  }
}

/**
 * Forge Async Event Consumer entry point for `preflight-analysis-queue`.
 */
export async function analysisConsumerHandler(
  event: { body?: AnalysisJobPayload }
): Promise<void> {
  const job = event?.body;
  if (!job?.issueId || !job?.issueKey) {
    console.warn('Analysis consumer received malformed event without issueId/issueKey.');
    return;
  }

  console.log(
    `[PreFlight][${job.correlationId}] Consumer starting analysis for ${job.issueKey}`
  );

  const store = new PreFlightStore();
  const jiraAdapter = new JiraAdapter();
  const confluenceAdapter = new ConfluenceAdapter();
  const bitbucketAdapter = new BitbucketAdapter();

  const finalState = await processAnalysisJob(job, {
    store,
    jiraAdapter,
    confluenceAdapter,
    bitbucketAdapter,
  });
  console.log(
    `[PreFlight][${job.correlationId}] Consumer finished ${job.issueKey} with status=${finalState.status}`
  );
}
