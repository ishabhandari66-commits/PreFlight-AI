import crypto from 'crypto';
import Resolver from '@forge/resolver';
import type {
  HumanDecisionRecord,
  IssueRunState,
  PanelViewModel,
} from '../shared/types';
import {
  HistoricalCorrectionPayloadSchema,
  HumanDecisionPayloadSchema,
  OutcomeRecordPayloadSchema,
} from '../shared/types';
import { PreFlightStore } from '../history/store';
import { buildHistoricalRecordFromOutcome } from '../history/matcher';
import { JiraAdapter } from '../integrations/jiraAdapter';
import { ConfluenceAdapter } from '../integrations/confluenceAdapter';
import { BitbucketAdapter } from '../integrations/bitbucketAdapter';
import { extractFeedbackFromJiraIssue } from '../intake/feedbackParser';
import { processAnalysisJob } from '../triggers/analysisConsumer';
import type { LLMProvider } from '../analysis/llmProvider';

export interface ResolverContextLike {
  accountId?: string;
  extension?: {
    issue?: {
      id?: string;
      key?: string;
    };
    project?: {
      key?: string;
    };
  };
}

export interface PanelResolverDeps {
  store: PreFlightStore;
  jiraAdapter: JiraAdapter;
  confluenceAdapter: ConfluenceAdapter;
  bitbucketAdapter: BitbucketAdapter;
  llmProvider?: LLMProvider | null;
}

export function mapRunStateToViewModel(state: IssueRunState): PanelViewModel {
  return {
    issueKey: state.issueKey,
    status: state.status,
    correlationId: state.correlationId,
    originalFeedback: {
      feedbackId: state.originalFeedback.feedbackId,
      source: state.originalFeedback.source,
      productArea: state.originalFeedback.productArea,
      title: state.originalFeedback.title,
      description: state.originalFeedback.description,
      stepsToReproduce: state.originalFeedback.stepsToReproduce,
      severity: state.originalFeedback.severity,
      additionalContext: state.originalFeedback.additionalContext,
      createdAt: state.originalFeedback.createdAt ?? state.updatedAt,
    },
    sourcesConsulted: state.sourcesConsulted,
    sourceDetails: state.sourceDetails,
    assessment: state.assessment,
    decisions: state.decisions,
    recordedOutcome: state.recordedOutcome,
    errorMessage: state.errorMessage,
    updatedAt: state.updatedAt,
    isDemoFallback: false,
  };
}

function requireIssueContext(context: ResolverContextLike): {
  issueId: string;
  issueKey: string;
  projectKey: string;
  accountId: string;
} {
  const issueId = context?.extension?.issue?.id;
  const issueKey = context?.extension?.issue?.key;
  if (!issueId || !issueKey) {
    throw new Error('Missing Jira issue context in Forge resolver request.');
  }
  const projectKey = context.extension?.project?.key || issueKey.split('-')[0];
  const accountId = context.accountId || 'jira-developer';
  return { issueId, issueKey, projectKey, accountId };
}

/**
 * Pure testable implementation of all Jira Issue Panel backend actions.
 */
export class PanelService {
  constructor(private readonly deps: PanelResolverDeps) {}

  async getPanelAssessment(context: ResolverContextLike): Promise<PanelViewModel> {
    const { issueId, issueKey, projectKey } = requireIssueContext(context);
    const existing = await this.deps.store.getIssueRunState(issueId);
    if (existing) {
      return mapRunStateToViewModel(existing);
    }

    // Issue existed prior to app installation or before trigger fired:
    // Fetch Jira issue cleanly and return an accurate pending state (never fabricate an assessment)
    try {
      const issue = await this.deps.jiraAdapter.fetchIssue(issueId);
      const feedback =
        (await this.deps.jiraAdapter.fetchFeedbackProperty(issueKey)) ??
        extractFeedbackFromJiraIssue(issue);

      const now = new Date().toISOString();
      const pendingState: IssueRunState = {
        issueKey,
        issueId,
        feedbackId: feedback.feedbackId,
        correlationId: `init-${crypto.randomUUID()}`,
        status: 'analysis_pending',
        originalFeedback: feedback,
        sourcesConsulted: {
          jira: 'checking',
          confluence: 'checking',
          bitbucket: 'checking',
        },
        decisions: [],
        retryCount: 0,
        updatedAt: now,
      };

      // Run analysis directly if no prior run exists on a legacy/existing issue so the developer gets real output
      const completed = await processAnalysisJob(
        {
          issueId,
          issueKey,
          projectKey,
          correlationId: pendingState.correlationId,
          attempt: 1,
          triggeredBy: 'issue_created_event',
        },
        this.deps
      );
      return mapRunStateToViewModel(completed);
    } catch (error) {
      const now = new Date().toISOString();
      return {
        issueKey,
        status: 'analysis_failed',
        originalFeedback: {
          feedbackId: `jira-${issueKey}`,
          source: 'jira-issue',
          productArea: 'general',
          title: `Issue ${issueKey}`,
          description: 'Original feedback could not be loaded from Jira.',
          stepsToReproduce: [],
          severity: 'unknown',
          createdAt: now,
        },
        sourcesConsulted: {
          jira: 'unavailable',
          confluence: 'unavailable',
          bitbucket: 'unavailable',
        },
        errorMessage:
          error instanceof Error ? error.message : 'Unable to load assessment state.',
        updatedAt: now,
      };
    }
  }

  async retryAnalysis(context: ResolverContextLike): Promise<PanelViewModel> {
    const { issueId, issueKey, projectKey } = requireIssueContext(context);
    const existing = await this.deps.store.getIssueRunState(issueId);
    const nextAttempt = (existing?.retryCount ?? 0) + 1;
    const correlationId = `retry-${crypto.randomUUID()}`;

    await this.deps.store.clearAnalysisLock(issueId);

    const updated = await processAnalysisJob(
      {
        issueId,
        issueKey,
        projectKey,
        correlationId,
        attempt: nextAttempt,
        triggeredBy: 'manual_retry',
      },
      this.deps
    );
    return mapRunStateToViewModel(updated);
  }

  async submitHumanDecision(
    context: ResolverContextLike,
    rawPayload: unknown
  ): Promise<PanelViewModel> {
    const { issueId, issueKey, projectKey, accountId } = requireIssueContext(context);
    const payload = HumanDecisionPayloadSchema.parse(rawPayload);

    const existing = await this.deps.store.getIssueRunState(issueId);
    if (!existing) {
      throw new Error(`No PreFlight assessment state found for ${issueKey}.`);
    }

    const now = new Date().toISOString();
    const createdSubtaskKeys: string[] = [];

    // Optional: create Jira subtasks ONLY when explicitly requested by the developer
    // Never modifies code, creates PRs, or deploys automatically.
    if (payload.createSubtasks && payload.action === 'select_solution') {
      const selectedSolution = existing.assessment?.solutions.find(
        (s) => s.id === payload.optionId
      );
      const summaries =
        payload.subtaskSummaries && payload.subtaskSummaries.length > 0
          ? payload.subtaskSummaries
          : [
              `[PreFlight] Implement ${selectedSolution?.title ?? payload.optionId ?? 'selected fix'}`,
              `[PreFlight] Run validation tests for ${issueKey}`,
            ];

      for (const summary of summaries.slice(0, 3)) {
        const subtaskKey = await this.deps.jiraAdapter.createSubtask(
          issueKey,
          projectKey,
          summary,
          `Created at developer request from PreFlight AI decision on ${issueKey}.\nSelected option: ${
            payload.optionId ?? 'N/A'
          }\nRationale: ${payload.reason}`
        );
        if (subtaskKey) {
          createdSubtaskKeys.push(subtaskKey);
        }
      }
    }

    const decisionRecord: HumanDecisionRecord = {
      action: payload.action,
      optionId: payload.optionId,
      reason: payload.reason,
      decidedBy: accountId,
      decidedAt: now,
      createdSubtaskKeys,
    };

    const nextStatus =
      payload.action === 'select_solution'
        ? 'solution_selected'
        : payload.action === 'request_investigation'
        ? 'investigation_required'
        : 'human_review';

    const updatedState: IssueRunState = {
      ...existing,
      status: nextStatus,
      decisions: [...existing.decisions, decisionRecord],
      updatedAt: now,
    };

    await this.deps.store.saveIssueRunState(updatedState);

    // Best-effort audit comment on Jira issue
    const actionLabel = payload.action.replace(/_/g, ' ');
    await this.deps.jiraAdapter.addDecisionComment(
      issueKey,
      `[PreFlight AI Human Decision] Action: ${actionLabel}${
        payload.optionId ? ` (${payload.optionId})` : ''
      }. Rationale: ${payload.reason}${
        createdSubtaskKeys.length > 0
          ? ` | Created subtasks: ${createdSubtaskKeys.join(', ')}`
          : ''
      }`
    );

    return mapRunStateToViewModel(updatedState);
  }

  async recordAssessmentOutcome(
    context: ResolverContextLike,
    rawPayload: unknown
  ): Promise<PanelViewModel> {
    const { issueId, issueKey, accountId } = requireIssueContext(context);
    const payload = OutcomeRecordPayloadSchema.parse(rawPayload);

    const existing = await this.deps.store.getIssueRunState(issueId);
    if (!existing) {
      throw new Error(`No PreFlight assessment state found for ${issueKey}.`);
    }

    const lastSelected = [...existing.decisions]
      .reverse()
      .find((d) => d.action === 'select_solution');

    const historicalRecord = buildHistoricalRecordFromOutcome({
      issueKey,
      issueId,
      feedback: existing.originalFeedback,
      assessment: existing.assessment,
      selectedOptionId: lastSelected?.optionId,
      payload,
      recordedBy: accountId,
    });

    // Persist to Forge Custom Entity Store so future issues learn from this outcome
    await this.deps.store.saveHistoricalRecord(historicalRecord);

    const now = new Date().toISOString();
    const updatedState: IssueRunState = {
      ...existing,
      status: 'outcome_recorded',
      recordedOutcome: historicalRecord,
      updatedAt: now,
    };

    await this.deps.store.saveIssueRunState(updatedState);

    await this.deps.jiraAdapter.addDecisionComment(
      issueKey,
      `[PreFlight AI Outcome Recorded] Outcome: ${payload.outcome}. Summary: ${payload.summary}${
        payload.prUrl ? ` | PR: ${payload.prUrl}` : ''
      }`
    );

    return mapRunStateToViewModel(updatedState);
  }

  async correctHistoricalOutcome(
    context: ResolverContextLike,
    rawPayload: unknown
  ) {
    const { accountId } = requireIssueContext(context);
    const payload = HistoricalCorrectionPayloadSchema.parse(rawPayload);
    const updated = await this.deps.store.correctHistoricalRecord(payload, accountId);
    if (!updated) {
      throw new Error(`Historical record ${payload.recordId} not found.`);
    }
    return updated;
  }
}

export function createPanelResolverHandler() {
  const resolver = new Resolver();

  const buildService = () =>
    new PanelService({
      store: new PreFlightStore(),
      jiraAdapter: new JiraAdapter(),
      confluenceAdapter: new ConfluenceAdapter(),
      bitbucketAdapter: new BitbucketAdapter(),
    });

  resolver.define('getPanelAssessment', async (req) => {
    const ctx = req.context as unknown as ResolverContextLike;
    const result = await buildService().getPanelAssessment(ctx);
    console.log(
      `[PreFlight] getPanelAssessment issue=${ctx?.extension?.issue?.key ?? 'unknown'} status=${result.status} hasAssessment=${Boolean(result.assessment)}`
    );
    return result;
  });

  resolver.define('retryAnalysis', async (req) => {
    return buildService().retryAnalysis(req.context as unknown as ResolverContextLike);
  });

  resolver.define('submitHumanDecision', async (req) => {
    return buildService().submitHumanDecision(
      req.context as unknown as ResolverContextLike,
      req.payload
    );
  });

  resolver.define('recordAssessmentOutcome', async (req) => {
    return buildService().recordAssessmentOutcome(
      req.context as unknown as ResolverContextLike,
      req.payload
    );
  });

  resolver.define('correctHistoricalOutcome', async (req) => {
    return buildService().correctHistoricalOutcome(
      req.context as unknown as ResolverContextLike,
      req.payload
    );
  });

  resolver.define('fetchLabels', async (req) => {
    const key = (req.context as unknown as ResolverContextLike)?.extension?.issue?.key;
    if (!key) return [];
    const jiraAdapter = new JiraAdapter();
    try {
      const issue = await jiraAdapter.fetchIssue(key);
      return issue.fields.labels ?? [];
    } catch {
      return [];
    }
  });

  return resolver.getDefinitions();
}
