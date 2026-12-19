import crypto from 'crypto';
import type { IssueRunState } from '../shared/types';
import { PreFlightStore } from '../history/store';
import { JiraAdapter } from '../integrations/jiraAdapter';
import { extractFeedbackFromJiraIssue } from '../intake/feedbackParser';

export const ANALYSIS_QUEUE_KEY = 'preflight-analysis-queue';

export interface JiraIssueCreatedEvent {
  issue?: {
    id?: string;
    key?: string;
    fields?: {
      summary?: string;
      description?: unknown;
      labels?: string[];
      components?: Array<{ name?: string }>;
      priority?: { name?: string };
      issuetype?: { name?: string; subtask?: boolean };
      project?: { key?: string };
      created?: string;
    };
  };
  atlassianId?: string;
  associatedUsers?: unknown[];
}

export interface AnalysisJobPayload {
  issueId: string;
  issueKey: string;
  projectKey: string;
  correlationId: string;
  attempt: number;
  triggeredBy: 'issue_created_event' | 'manual_retry';
}

export interface AnalysisQueueDispatcher {
  enqueue(job: AnalysisJobPayload): Promise<void>;
}

/**
 * Production Forge Async Events Queue dispatcher (@forge/events).
 */
export class ForgeQueueDispatcher implements AnalysisQueueDispatcher {
  async enqueue(job: AnalysisJobPayload): Promise<void> {
    const { Queue } = await import('@forge/events');
    const queue = new Queue({ key: ANALYSIS_QUEUE_KEY });
    await queue.push({
      body: job as unknown as Record<string, unknown>,
    });
  }
}

export interface IssueCreatedDeps {
  store: PreFlightStore;
  jiraAdapter: JiraAdapter;
  queue: AnalysisQueueDispatcher;
  allowedProjects?: string[];
}

export interface TriggerOutcome {
  action: 'enqueued' | 'skipped_ineligible' | 'skipped_duplicate';
  issueKey?: string;
  correlationId?: string;
  reason?: string;
}

/**
 * Evaluates whether a Jira issue-created event is eligible for automatic PreFlight AI analysis:
 * - Must have issue id & key
 * - Ignores subtasks and self-generated PreFlight subtasks (prevents infinite loops!)
 * - Optionally filters by PREFLIGHT_ALLOWED_PROJECTS env var if configured
 */
export function checkIssueEligibility(
  event: JiraIssueCreatedEvent,
  allowedProjects?: string[]
): { eligible: boolean; reason?: string } {
  const issue = event.issue;
  if (!issue?.id || !issue?.key) {
    return { eligible: false, reason: 'Event missing issue id or key.' };
  }

  const labels = issue.fields?.labels ?? [];
  if (labels.includes('preflight-subtask') || labels.includes('preflight-ignore')) {
    return { eligible: false, reason: 'Ignoring self-generated PreFlight subtask or opted-out issue.' };
  }

  const issueType = issue.fields?.issuetype;
  if (issueType?.subtask === true || (issueType?.name ?? '').toLowerCase().includes('subtask')) {
    return { eligible: false, reason: 'Subtasks are excluded from automatic PreFlight analysis.' };
  }

  const projectKey = issue.fields?.project?.key || issue.key.split('-')[0];
  if (allowedProjects && allowedProjects.length > 0) {
    const normalized = allowedProjects.map((p) => p.trim().toUpperCase()).filter(Boolean);
    if (normalized.length > 0 && !normalized.includes(projectKey.toUpperCase())) {
      return {
        eligible: false,
        reason: `Project ${projectKey} is not in PREFLIGHT_ALLOWED_PROJECTS.`,
      };
    }
  }

  return { eligible: true };
}

/**
 * Step 3: Automatic Jira Trigger (avi:jira:created:issue).
 * - Checks eligibility & ignores self-generated events
 * - Enforces idempotency on issueId so duplicate Forge event deliveries never create duplicate runs
 * - Persists `analysis_pending` state
 * - Enqueues asynchronous analysis job so developers never need to click "Analyse"
 */
export async function handleIssueCreatedEvent(
  event: JiraIssueCreatedEvent,
  deps: IssueCreatedDeps
): Promise<TriggerOutcome> {
  const envProjects = process.env.PREFLIGHT_ALLOWED_PROJECTS
    ? process.env.PREFLIGHT_ALLOWED_PROJECTS.split(',')
    : undefined;
  const eligibility = checkIssueEligibility(event, deps.allowedProjects ?? envProjects);

  if (!eligibility.eligible) {
    return {
      action: 'skipped_ineligible',
      issueKey: event.issue?.key,
      reason: eligibility.reason,
    };
  }

  const issueId = event.issue!.id!;
  const issueKey = event.issue!.key!;
  const projectKey = event.issue!.fields?.project?.key || issueKey.split('-')[0];

  // Idempotency guard: prevent duplicate automatic runs for the same issue
  const existingLock = await deps.store.getAnalysisLock(issueId);
  if (existingLock && existingLock.status !== 'analysis_failed') {
    return {
      action: 'skipped_duplicate',
      issueKey,
      correlationId: existingLock.correlationId,
      reason: `Analysis already initiated (status: ${existingLock.status}).`,
    };
  }

  const existingState = await deps.store.getIssueRunState(issueId);
  if (
    existingState &&
    existingState.status !== 'feedback_received' &&
    existingState.status !== 'analysis_failed'
  ) {
    return {
      action: 'skipped_duplicate',
      issueKey,
      correlationId: existingState.correlationId,
      reason: `Run state already exists in status ${existingState.status}.`,
    };
  }

  const now = new Date().toISOString();
  const correlationId = existingState?.correlationId ?? `run-${crypto.randomUUID()}`;

  // Claim idempotency lock BEFORE pushing to queue
  await deps.store.setAnalysisLock({
    issueId,
    issueKey,
    correlationId,
    status: 'analysis_pending',
    startedAt: now,
    updatedAt: now,
  });

  // Ensure original feedback is preserved (either from Web Trigger intake, Jira issue property, or Jira issue fields)
  let originalFeedback = existingState?.originalFeedback;
  if (!originalFeedback) {
    originalFeedback = (await deps.jiraAdapter.fetchFeedbackProperty(issueKey)) ?? undefined;
  }
  if (!originalFeedback) {
    let issueFields = event.issue?.fields;
    if (!issueFields?.summary) {
      try {
        const fetched = await deps.jiraAdapter.fetchIssue(issueId);
        issueFields = fetched.fields;
      } catch {
        // Use whatever fields arrived on the event
      }
    }
    originalFeedback = extractFeedbackFromJiraIssue({
      id: issueId,
      key: issueKey,
      fields: issueFields,
    });
  }

  const pendingState: IssueRunState = {
    issueKey,
    issueId,
    feedbackId: originalFeedback.feedbackId,
    correlationId,
    status: 'analysis_pending',
    originalFeedback,
    sourcesConsulted: {
      jira: 'checking',
      confluence: 'checking',
      bitbucket: 'checking',
    },
    decisions: existingState?.decisions ?? [],
    recordedOutcome: existingState?.recordedOutcome,
    retryCount: existingState?.retryCount ?? 0,
    updatedAt: now,
  };

  await deps.store.saveIssueRunState(pendingState);

  try {
    await deps.queue.enqueue({
      issueId,
      issueKey,
      projectKey,
      correlationId,
      attempt: (existingState?.retryCount ?? 0) + 1,
      triggeredBy: 'issue_created_event',
    });

    return {
      action: 'enqueued',
      issueKey,
      correlationId,
    };
  } catch (error) {
    const errMsg =
      error instanceof Error ? error.message : 'Failed to enqueue PreFlight analysis job.';
    await deps.store.saveIssueRunState({
      ...pendingState,
      status: 'analysis_failed',
      errorMessage: errMsg,
      updatedAt: new Date().toISOString(),
    });
    await deps.store.setAnalysisLock({
      issueId,
      issueKey,
      correlationId,
      status: 'analysis_failed',
      startedAt: now,
      updatedAt: new Date().toISOString(),
    });
    throw error;
  }
}

/**
 * Forge Trigger entry point for avi:jira:created:issue
 */
export async function issueCreatedTriggerHandler(
  event: JiraIssueCreatedEvent
): Promise<TriggerOutcome> {
  const store = new PreFlightStore();
  const jiraAdapter = new JiraAdapter();
  const queue = new ForgeQueueDispatcher();
  return handleIssueCreatedEvent(event, { store, jiraAdapter, queue });
}
