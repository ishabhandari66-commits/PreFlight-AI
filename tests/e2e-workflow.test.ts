import { computeFeedbackSignature } from '../src/intake/auth';
import { handleFeedbackIntake } from '../src/intake/webtrigger';
import {
  handleIssueCreatedEvent,
  type AnalysisJobPayload,
} from '../src/triggers/issueCreated';
import { processAnalysisJob } from '../src/triggers/analysisConsumer';
import { PanelService } from '../src/resolver/panelResolver';
import { InMemoryStorageBackend, PreFlightStore } from '../src/history/store';
import { JiraAdapter, type JiraClient } from '../src/integrations/jiraAdapter';
import { ConfluenceAdapter, type ConfluenceClient } from '../src/integrations/confluenceAdapter';
import { BitbucketAdapter } from '../src/integrations/bitbucketAdapter';

/**
 * End-to-End Verification of ALL 20 MVP Acceptance Criteria:
 * Feedback Intake -> Jira Issue -> Automatic Trigger -> Async Context & Analysis ->
 * Jira Panel Review -> Human Decision (+ Subtasks) -> Outcome Recording ->
 * Second Similar Issue Retrieves Prior Historical Outcome + Error Recovery.
 */
describe('End-to-End MVP Workflow (Steps 1–9 & All Acceptance Criteria)', () => {
  const SECRET = 'e2e-shared-secret-key';

  test('executes full 9-step lifecycle and retrieves Issue #1 outcome on Issue #2', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    let issueSeq = 100;
    const issuesDb = new Map<string, { id: string; key: string; fields: Record<string, unknown> }>();
    const comments: Array<{ issueKey: string; body: string }> = [];
    const createdSubtasks: string[] = [];

    const mockJiraClient: JiraClient = {
      async requestApp(path, init) {
        if (path.startsWith('/rest/api/3/project/search')) {
          return { ok: true, status: 200, json: async () => ({ values: [{ key: 'PAY' }] }), text: async () => '' };
        }
        if (path === '/rest/api/3/issue' && init?.method === 'POST') {
          issueSeq += 1;
          const body = JSON.parse(String(init.body));
          const key = `PAY-${issueSeq}`;
          const id = String(10000 + issueSeq);
          issuesDb.set(id, { id, key, fields: body.fields });
          if (body.fields?.issuetype?.name === 'Subtask') {
            createdSubtasks.push(key);
          }
          return { ok: true, status: 201, json: async () => ({ id, key }), text: async () => '' };
        }
        if (path.includes('/properties/preflight-feedback')) {
          return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
        }
        if (path.endsWith('/comment') && init?.method === 'POST') {
          const key = path.split('/')[4];
          comments.push({ issueKey: key, body: String(init.body) });
          return { ok: true, status: 201, json: async () => ({}), text: async () => '' };
        }
        if (path.startsWith('/rest/api/3/issue/')) {
          const idOrKey = decodeURIComponent(path.split('/')[4].split('?')[0]);
          const found =
            issuesDb.get(idOrKey) ??
            Array.from(issuesDb.values()).find((i) => i.key === idOrKey);
          if (found) {
            return { ok: true, status: 200, json: async () => found, text: async () => '' };
          }
          return { ok: false, status: 404, json: async () => ({}), text: async () => 'Not found' };
        }
        if (path === '/rest/api/3/search/jql') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ issues: Array.from(issuesDb.values()) }),
            text: async () => '',
          };
        }
        return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
      },
    };

    const mockConfluenceClient: ConfluenceClient = {
      async requestApp() {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                id: 'conf-1',
                title: 'ADR-014: Checkout Payment Idempotency',
                space: { key: 'ENG' },
                excerpt: 'Checkout must validate idempotency keys prior to gateway capture.',
                _links: { webui: '/spaces/ENG/pages/1' },
              },
            ],
          }),
          text: async () => '',
        };
      },
    };

    const jiraAdapter = new JiraAdapter(mockJiraClient, 'https://adityarwt000.atlassian.net');
    const confluenceAdapter = new ConfluenceAdapter(
      mockConfluenceClient,
      'https://adityarwt000.atlassian.net'
    );
    // Intentionally leave Bitbucket unconfigured to verify unavailable source reporting!
    const bitbucketAdapter = new BitbucketAdapter(undefined, { workspace: '', repoSlug: '' });

    const queuedJobs: AnalysisJobPayload[] = [];
    const queue = { enqueue: async (job: AnalysisJobPayload) => { queuedJobs.push(job); } };

    // ------------------------------------------------------------------
    // ISSUE #1: Feedback Intake -> Jira Issue -> Auto Trigger -> Analysis
    // ------------------------------------------------------------------
    const feedback1Raw = JSON.stringify({
      feedbackId: 'fb-e2e-001',
      source: 'product-feedback-form',
      productArea: 'checkout',
      title: 'Payment deducted but order failed during slow network',
      description:
        'My card was charged twice when checkout kept loading on mobile network and then failed.',
      stepsToReproduce: ['Add item to cart', 'Submit payment on slow 4G', 'Observe failure'],
      severity: 'high',
    });
    const ts1 = String(Math.floor(Date.now() / 1000));
    const sig1 = computeFeedbackSignature(feedback1Raw, ts1, SECRET);

    const intakeRes1 = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {
          'x-preflight-timestamp': ts1,
          'x-preflight-signature': `sha256=${sig1}`,
        },
        body: feedback1Raw,
      },
      { store, jiraAdapter, authConfig: { primarySecret: SECRET } }
    );
    expect(intakeRes1.statusCode).toBe(201);
    const { issueId: issue1Id, issueKey: issue1Key } = JSON.parse(intakeRes1.body);
    expect(issue1Key).toBe('PAY-101');

    // Step 3: Automatic avi:jira:created:issue trigger (developer does NOT click Analyse)
    const triggerRes1 = await handleIssueCreatedEvent(
      {
        issue: {
          id: issue1Id,
          key: issue1Key,
          fields: { project: { key: 'PAY' }, issuetype: { name: 'Task', subtask: false } },
        },
      },
      { store, jiraAdapter, queue }
    );
    expect(triggerRes1.action).toBe('enqueued');
    expect(queuedJobs).toHaveLength(1);

    // Step 4-7: Async consumer runs context retrieval + analysis
    const state1 = await processAnalysisJob(queuedJobs[0], {
      store,
      jiraAdapter,
      confluenceAdapter,
      bitbucketAdapter,
      llmProvider: null,
    });
    expect(state1.status).toBe('assessment_ready');
    expect(state1.sourcesConsulted.jira).toBe('available');
    expect(state1.sourcesConsulted.confluence).toBe('available');
    expect(state1.sourcesConsulted.bitbucket).toBe('unavailable');
    expect(state1.sourceDetails?.bitbucket.reason).toContain('not configured');
    expect(state1.assessment?.solutions.length).toBeGreaterThanOrEqual(2);

    // Step 8: Human Decision in Jira Panel (Select Option 1 + create subtasks, NO auto code changes)
    const panelService = new PanelService({
      store,
      jiraAdapter,
      confluenceAdapter,
      bitbucketAdapter,
      llmProvider: null,
    });
    const ctx1 = {
      accountId: 'dev-aditya',
      extension: { issue: { id: issue1Id, key: issue1Key }, project: { key: 'PAY' } },
    };

    const panelView1 = await panelService.getPanelAssessment(ctx1);
    expect(panelView1.originalFeedback.feedbackId).toBe('fb-e2e-001');
    expect(panelView1.status).toBe('assessment_ready');

    const afterDecision = await panelService.submitHumanDecision(ctx1, {
      action: 'select_solution',
      optionId: 'option-1',
      reason: 'Aligns with ADR-014 and minimizes duplicate charge regression risk.',
      createSubtasks: true,
    });
    expect(afterDecision.status).toBe('solution_selected');
    expect(createdSubtasks.length).toBe(2);
    expect(comments.length).toBeGreaterThanOrEqual(1);

    // Verify self-generated subtask trigger is ignored (no infinite loop!)
    const subtaskTrigger = await handleIssueCreatedEvent(
      {
        issue: {
          id: '10102',
          key: createdSubtasks[0],
          fields: {
            labels: ['preflight-ai', 'preflight-subtask'],
            issuetype: { name: 'Subtask', subtask: true },
            project: { key: 'PAY' },
          },
        },
      },
      { store, jiraAdapter, queue }
    );
    expect(subtaskTrigger.action).toBe('skipped_ineligible');

    // Step 9: Developer records implementation outcome -> persists to Custom Entity Store
    const afterOutcome = await panelService.recordAssessmentOutcome(ctx1, {
      outcome: 'Successful',
      selectedApproach: 'Idempotency key enforcement in checkoutService',
      changedFiles: ['src/services/checkoutService.ts'],
      prUrl: 'https://bitbucket.org/example/commerce/pull-requests/101',
      testsExecuted: ['Duplicate checkout idempotency integration test'],
      testResults: 'Passed all 12 tests in staging',
      regressions: [],
      summary: 'Idempotency key check completely eliminated duplicate charges on mobile retries.',
    });
    expect(afterOutcome.status).toBe('outcome_recorded');
    expect(afterOutcome.recordedOutcome?.provenance.provenanceType).toBe('human-confirmed');

    // ------------------------------------------------------------------
    // ISSUE #2: Second similar issue automatically retrieves Issue #1's outcome!
    // ------------------------------------------------------------------
    const feedback2Raw = JSON.stringify({
      feedbackId: 'fb-e2e-002',
      source: 'product-feedback-form',
      productArea: 'checkout',
      title: 'Checkout payment charged while order failed to save',
      description:
        'Customer saw checkout loading spinner hang and bank deducted payment without an order.',
      stepsToReproduce: ['Submit checkout on slow connection'],
      severity: 'high',
    });
    const ts2 = String(Math.floor(Date.now() / 1000));
    const sig2 = computeFeedbackSignature(feedback2Raw, ts2, SECRET);

    const intakeRes2 = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {
          'x-preflight-timestamp': ts2,
          'x-preflight-signature': `sha256=${sig2}`,
        },
        body: feedback2Raw,
      },
      { store, jiraAdapter, authConfig: { primarySecret: SECRET } }
    );
    expect(intakeRes2.statusCode).toBe(201);
    const { issueId: issue2Id, issueKey: issue2Key } = JSON.parse(intakeRes2.body);

    await handleIssueCreatedEvent(
      {
        issue: {
          id: issue2Id,
          key: issue2Key,
          fields: { project: { key: 'PAY' }, issuetype: { name: 'Task', subtask: false } },
        },
      },
      { store, jiraAdapter, queue }
    );

    const state2 = await processAnalysisJob(queuedJobs[queuedJobs.length - 1], {
      store,
      jiraAdapter,
      confluenceAdapter,
      bitbucketAdapter,
      llmProvider: null,
    });

    expect(state2.status).toBe('assessment_ready');
    const matchedPrior = state2.assessment?.historicalMatches.find(
      (m) => m.issueKey === issue1Key
    );
    expect(matchedPrior).toBeDefined();
    expect(matchedPrior?.outcome).toBe('Successful');
    expect(matchedPrior?.provenanceType).toBe('human-confirmed');
    expect(matchedPrior?.prUrl).toBe('https://bitbucket.org/example/commerce/pull-requests/101');
    expect(matchedPrior?.matchReason).toContain('checkout');

    // Verify developer can correct a historical record with full audit trail
    const corrected = await panelService.correctHistoricalOutcome(ctx1, {
      recordId: `hist-${issue1Key}`,
      outcome: 'Partially successful',
      note: 'Edge case surfaced for Apple Pay retries.',
      markUnverified: false,
    });
    expect(corrected.outcome.status).toBe('Partially successful');
    expect(corrected.provenance.corrections).toHaveLength(1);
    expect(corrected.provenance.corrections[0].updatedBy).toBe('dev-aditya');

    // Verify retryAnalysis recovers cleanly
    const retried = await panelService.retryAnalysis(ctx1);
    expect(retried.status).toBe('assessment_ready');
  });
});
