import {
  handleIssueCreatedEvent,
  type AnalysisJobPayload,
  type JiraIssueCreatedEvent,
} from '../src/triggers/issueCreated';
import { InMemoryStorageBackend, PreFlightStore } from '../src/history/store';
import { JiraAdapter, type JiraClient } from '../src/integrations/jiraAdapter';

function buildStubJiraClient(): JiraClient {
  return {
    async requestApp() {
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
    },
  };
}

describe('Phase 1 & 6 — Automatic Jira Issue-Created Trigger & Idempotency', () => {
  test('enqueues automatic analysis once and suppresses duplicate event deliveries', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const enqueued: AnalysisJobPayload[] = [];
    const queue = {
      enqueue: async (job: AnalysisJobPayload) => {
        enqueued.push(job);
      },
    };

    const event: JiraIssueCreatedEvent = {
      issue: {
        id: '10104',
        key: 'PAY-104',
        fields: {
          summary: 'Payment deducted but order failed',
          description: 'Customer payment succeeded on card but no order appeared.',
          labels: ['preflight-ai', 'customer-feedback'],
          issuetype: { name: 'Task', subtask: false },
          project: { key: 'PAY' },
        },
      },
    };

    const first = await handleIssueCreatedEvent(event, {
      store,
      jiraAdapter: new JiraAdapter(buildStubJiraClient()),
      queue,
    });
    expect(first.action).toBe('enqueued');
    expect(enqueued).toHaveLength(1);

    const savedState = await store.getIssueRunState('10104');
    expect(savedState?.status).toBe('analysis_pending');

    // Duplicate Forge event delivery must NOT enqueue a second run
    const duplicate = await handleIssueCreatedEvent(event, {
      store,
      jiraAdapter: new JiraAdapter(buildStubJiraClient()),
      queue,
    });
    expect(duplicate.action).toBe('skipped_duplicate');
    expect(enqueued).toHaveLength(1);
  });

  test('ignores self-generated PreFlight subtasks and standard subtasks to prevent loops', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const enqueued: AnalysisJobPayload[] = [];
    const queue = { enqueue: async (job: AnalysisJobPayload) => { enqueued.push(job); } };

    const subtaskEvent: JiraIssueCreatedEvent = {
      issue: {
        id: '10105',
        key: 'PAY-105',
        fields: {
          summary: '[PreFlight] Implement Option 1',
          labels: ['preflight-ai', 'preflight-subtask'],
          issuetype: { name: 'Subtask', subtask: true },
          project: { key: 'PAY' },
        },
      },
    };

    const result = await handleIssueCreatedEvent(subtaskEvent, {
      store,
      jiraAdapter: new JiraAdapter(buildStubJiraClient()),
      queue,
    });
    expect(result.action).toBe('skipped_ineligible');
    expect(enqueued).toHaveLength(0);
  });

  test('filters ineligible projects when allowedProjects is configured', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const enqueued: AnalysisJobPayload[] = [];
    const queue = { enqueue: async (job: AnalysisJobPayload) => { enqueued.push(job); } };

    const result = await handleIssueCreatedEvent(
      {
        issue: {
          id: '20001',
          key: 'HR-12',
          fields: {
            summary: 'Onboarding desk request',
            issuetype: { name: 'Task', subtask: false },
            project: { key: 'HR' },
          },
        },
      },
      {
        store,
        jiraAdapter: new JiraAdapter(buildStubJiraClient()),
        queue,
        allowedProjects: ['PAY', 'ENG'],
      }
    );

    expect(result.action).toBe('skipped_ineligible');
    expect(enqueued).toHaveLength(0);
  });
});
