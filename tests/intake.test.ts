import { computeFeedbackSignature } from '../src/intake/auth';
import { handleFeedbackIntake } from '../src/intake/webtrigger';
import { InMemoryStorageBackend, PreFlightStore } from '../src/history/store';
import { JiraAdapter, type JiraClient } from '../src/integrations/jiraAdapter';
import { SAMPLE_FEEDBACK } from '../src/shared/fixtures';

function createMockJiraClient() {
  let counter = 100;
  const createdPayloads: unknown[] = [];

  const client: JiraClient = {
    async requestApp(path: string, init?: RequestInit) {
      if (path.startsWith('/rest/api/3/project/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ values: [{ key: 'PAY' }] }),
          text: async () => '',
        };
      }
      if (path === '/rest/api/3/issue' && init?.method === 'POST') {
        counter += 1;
        createdPayloads.push(JSON.parse(String(init.body)));
        return {
          ok: true,
          status: 201,
          json: async () => ({ id: String(10000 + counter), key: `PAY-${counter}` }),
          text: async () => '',
        };
      }
      if (path.includes('/properties/preflight-feedback')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({}),
          text: async () => '',
        };
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => 'Not found' };
    },
  };

  return { client, createdPayloads };
}

describe('Phase 1 & 6 — Secure Feedback Intake Web Trigger', () => {
  const SECRET = 'super-secret-intake-key-2026';
  const OLD_SECRET = 'previous-rotated-secret-2025';

  test('rejects unauthenticated requests with 401', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const { client } = createMockJiraClient();
    const res = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {},
        body: JSON.stringify(SAMPLE_FEEDBACK),
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
      }
    );
    expect(res.statusCode).toBe(401);
  });

  test('rejects invalid HMAC signatures and expired timestamps', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const { client } = createMockJiraClient();
    const rawBody = JSON.stringify(SAMPLE_FEEDBACK);
    const nowSec = String(Math.floor(Date.now() / 1000));

    const badSig = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {
          'x-preflight-timestamp': nowSec,
          'x-preflight-signature': 'sha256=deadbeef',
        },
        body: rawBody,
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
      }
    );
    expect(badSig.statusCode).toBe(401);

    const oldTs = String(Math.floor(Date.now() / 1000) - 600);
    const oldSig = computeFeedbackSignature(rawBody, oldTs, SECRET);
    const expired = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {
          'x-preflight-timestamp': oldTs,
          'x-preflight-signature': `sha256=${oldSig}`,
        },
        body: rawBody,
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
      }
    );
    expect(expired.statusCode).toBe(401);
  });

  test('accepts valid HMAC-SHA256 request, creates exactly one Jira issue, and deduplicates retries', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const { client, createdPayloads } = createMockJiraClient();
    const rawBody = JSON.stringify(SAMPLE_FEEDBACK);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = computeFeedbackSignature(rawBody, ts, SECRET);

    const req = {
      method: 'POST',
      headers: {
        'x-preflight-timestamp': ts,
        'x-preflight-signature': `sha256=${sig}`,
      },
      body: rawBody,
    };

    const first = await handleFeedbackIntake(req, {
      store,
      jiraAdapter: new JiraAdapter(client),
      authConfig: { primarySecret: SECRET },
    });
    expect(first.statusCode).toBe(201);
    const firstBody = JSON.parse(first.body);
    expect(firstBody.issueKey).toBe('PAY-101');
    expect(firstBody.duplicate).toBe(false);
    expect(createdPayloads).toHaveLength(1);

    // Retry with identical feedbackId must NOT create a second Jira issue
    const second = await handleFeedbackIntake(req, {
      store,
      jiraAdapter: new JiraAdapter(client),
      authConfig: { primarySecret: SECRET },
    });
    expect(second.statusCode).toBe(200);
    const secondBody = JSON.parse(second.body);
    expect(secondBody.duplicate).toBe(true);
    expect(secondBody.issueKey).toBe('PAY-101');
    expect(createdPayloads).toHaveLength(1);
  });

  test('supports zero-downtime secret rotation via secondary secret', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const { client } = createMockJiraClient();
    const rawBody = JSON.stringify({ ...SAMPLE_FEEDBACK, feedbackId: 'fb-rotated-1' });
    const ts = String(Math.floor(Date.now() / 1000));
    const sigWithOld = computeFeedbackSignature(rawBody, ts, OLD_SECRET);

    const res = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: {
          'x-preflight-timestamp': ts,
          'x-preflight-signature': `sha256=${sigWithOld}`,
        },
        body: rawBody,
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET, secondarySecret: OLD_SECRET },
      }
    );
    expect(res.statusCode).toBe(201);
  });

  test('enforces payload size limits and rate limiting abuse controls', async () => {
    const store = new PreFlightStore(new InMemoryStorageBackend());
    const { client } = createMockJiraClient();

    // Oversized payload
    const huge = JSON.stringify({ ...SAMPLE_FEEDBACK, description: 'a'.repeat(40_000) });
    const tooLarge = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}` },
        body: huge,
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
      }
    );
    expect(tooLarge.statusCode).toBe(413);

    // Rate limit of 1 req/min
    const okReq = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}`, 'x-forwarded-for': '10.0.0.5' },
        body: JSON.stringify({ ...SAMPLE_FEEDBACK, feedbackId: 'fb-rl-1' }),
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
        rateLimitPerMinute: 1,
      }
    );
    expect(okReq.statusCode).toBe(201);

    const rateLimited = await handleFeedbackIntake(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}`, 'x-forwarded-for': '10.0.0.5' },
        body: JSON.stringify({ ...SAMPLE_FEEDBACK, feedbackId: 'fb-rl-2' }),
      },
      {
        store,
        jiraAdapter: new JiraAdapter(client),
        authConfig: { primarySecret: SECRET },
        rateLimitPerMinute: 1,
      }
    );
    expect(rateLimited.statusCode).toBe(429);
  });
});
