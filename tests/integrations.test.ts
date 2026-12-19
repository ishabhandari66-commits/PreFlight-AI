import { JiraAdapter, type JiraClient } from '../src/integrations/jiraAdapter';
import { ConfluenceAdapter, type ConfluenceClient } from '../src/integrations/confluenceAdapter';
import { BitbucketAdapter, type HttpFetcher } from '../src/integrations/bitbucketAdapter';
import { SAMPLE_FEEDBACK } from '../src/shared/fixtures';

describe('Phase 2 — Jira, Confluence, and Bitbucket Cloud Context Adapters', () => {
  test('JiraAdapter queries POST /rest/api/3/search/jql with explicit fields and handles failures honestly', async () => {
    let calledPath = '';
    let calledBody: Record<string, unknown> = {};

    const okClient: JiraClient = {
      async requestApp(path, init) {
        calledPath = path;
        calledBody = JSON.parse(String(init?.body || '{}'));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            issues: [
              {
                id: '10081',
                key: 'PAY-81',
                fields: {
                  summary: 'Checkout spinner stuck',
                  status: { name: 'Done' },
                  labels: ['checkout'],
                  components: [{ name: 'checkout-service' }],
                },
              },
            ],
          }),
          text: async () => '',
        };
      },
    };

    const adapter = new JiraAdapter(okClient, 'https://adityarwt000.atlassian.net');
    const result = await adapter.retrieveRelatedContext('PAY', 'PAY-104', SAMPLE_FEEDBACK);

    expect(calledPath).toBe('/rest/api/3/search/jql');
    expect(Array.isArray(calledBody.fields)).toBe(true);
    expect(result.status.availability).toBe('available');
    expect(result.relatedIssues).toHaveLength(1);
    expect(result.relatedIssues[0].url).toBe('https://adityarwt000.atlassian.net/browse/PAY-81');

    // Error handling test
    const failClient: JiraClient = {
      async requestApp() {
        return { ok: false, status: 503, json: async () => ({}), text: async () => 'Service unavailable' };
      },
    };
    const failRes = await new JiraAdapter(failClient).retrieveRelatedContext('PAY', 'PAY-104', SAMPLE_FEEDBACK);
    expect(failRes.status.availability).toBe('unavailable');
    expect(failRes.status.reason).toContain('503');
  });

  test('ConfluenceAdapter retrieves CQL pages and reports unavailable explicitly on 403/404', async () => {
    const okClient: ConfluenceClient = {
      async requestApp() {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                id: '201',
                title: 'ADR-014 Checkout Idempotency',
                space: { key: 'ENG' },
                excerpt: '<p>Every checkout call requires an idempotencyKey.</p>',
                _links: { webui: '/spaces/ENG/pages/201' },
              },
            ],
          }),
          text: async () => '',
        };
      },
    };

    const okRes = await new ConfluenceAdapter(okClient, 'https://adityarwt000.atlassian.net').retrieveRelevantDocs(
      SAMPLE_FEEDBACK
    );
    expect(okRes.status.availability).toBe('available');
    expect(okRes.pages[0].title).toContain('ADR-014');
    expect(okRes.pages[0].excerpt).not.toContain('<p>');

    const deniedClient: ConfluenceClient = {
      async requestApp() {
        return { ok: false, status: 403, json: async () => ({}), text: async () => 'Forbidden' };
      },
    };
    const deniedRes = await new ConfluenceAdapter(deniedClient).retrieveRelevantDocs(SAMPLE_FEEDBACK);
    expect(deniedRes.status.availability).toBe('unavailable');
    expect(deniedRes.status.reason).toContain('403');
  });

  test('BitbucketAdapter operates strictly read-only (GET) and reports unavailable when unconfigured', async () => {
    const unconfigured = await new BitbucketAdapter(undefined, {
      workspace: '',
      repoSlug: '',
    }).retrieveRepositoryContext(SAMPLE_FEEDBACK);
    expect(unconfigured.status.availability).toBe('unavailable');
    expect(unconfigured.status.reason).toContain('not configured');

    const methodsUsed: string[] = [];
    const mockFetch: HttpFetcher = async (url, init) => {
      methodsUsed.push((init?.method || 'GET').toUpperCase());
      if (url.includes('/commits/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            values: [{ hash: 'a1b2c3d4e5f6', message: 'fix checkout retry', date: '2026-12-01T00:00:00Z' }],
          }),
          text: async () => '',
        };
      }
      if (url.includes('/pullrequests')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            values: [{ id: 81, title: 'Increase checkout timeout', state: 'MERGED', description: 'timeout fix' }],
          }),
          text: async () => '',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          values: [
            {
              file: { path: 'src/services/checkoutService.ts' },
              content_matches: [
                { lines: [{ segments: [{ text: 'submitCheckout(cartId)' }] }] },
              ],
            },
          ],
        }),
        text: async () => '',
      };
    };

    const res = await new BitbucketAdapter(mockFetch, {
      workspace: 'example',
      repoSlug: 'commerce',
      branch: 'main',
    }).retrieveRepositoryContext(SAMPLE_FEEDBACK);

    expect(res.status.availability).toBe('available');
    expect(res.files[0].path).toBe('src/services/checkoutService.ts');
    expect(res.pullRequests).toHaveLength(1);
    expect(res.commits).toHaveLength(1);
    // Strict read-only invariant: every Bitbucket request must be GET
    expect(methodsUsed.every((m) => m === 'GET')).toBe(true);
  });
});
