import type {
  CustomerFeedbackPayload,
  JiraContextIssue,
  SourceStatusDetail,
} from '../shared/types';
import {
  buildJiraFeedbackAdf,
  CUSTOMER_FEEDBACK_LABEL,
  extractTextFromAdf,
  PREFLIGHT_LABEL,
} from '../intake/feedbackParser';
import { redactSensitiveText, truncateText } from '../shared/privacy';

export interface JiraHttpResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface JiraClient {
  requestApp(path: string, init?: RequestInit): Promise<JiraHttpResponse>;
  requestUser?(path: string, init?: RequestInit): Promise<JiraHttpResponse>;
}

/**
 * Production Jira client backed by @forge/api (using route-compatible unsafe paths via assumeTrustedRoute).
 */
export class ForgeJiraClient implements JiraClient {
  async requestApp(path: string, init?: RequestInit): Promise<JiraHttpResponse> {
    const forgeApi = await import('@forge/api');
    const api = forgeApi.default;
    const trusted = forgeApi.assumeTrustedRoute(path);
    return api.asApp().requestJira(trusted, init as never) as unknown as JiraHttpResponse;
  }

  async requestUser(path: string, init?: RequestInit): Promise<JiraHttpResponse> {
    const forgeApi = await import('@forge/api');
    const api = forgeApi.default;
    const trusted = forgeApi.assumeTrustedRoute(path);
    return api.asUser().requestJira(trusted, init as never) as unknown as JiraHttpResponse;
  }
}

export interface JiraContextResult {
  status: SourceStatusDetail;
  relatedIssues: JiraContextIssue[];
  components: string[];
  labels: string[];
}

export interface CreatedJiraIssue {
  id: string;
  key: string;
  self?: string;
}

function sanitizeLabel(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

function extractSearchTerms(feedback: CustomerFeedbackPayload): string[] {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'after',
    'before', 'into', 'have', 'gets', 'keeps', 'sometimes', 'error', 'issue',
    'problem', 'does', 'not', 'but', 'then', 'user', 'customer',
  ]);
  const text = `${feedback.productArea} ${feedback.title} ${feedback.description}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ');
  const tokens = text
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w));
  return Array.from(new Set(tokens)).slice(0, 5);
}

function escapeJqlTerm(term: string): string {
  return term.replace(/["\\]/g, '');
}

export class JiraAdapter {
  constructor(
    private readonly client: JiraClient = new ForgeJiraClient(),
    private readonly siteBaseUrl?: string
  ) {}

  private buildIssueUrl(key: string): string | undefined {
    const base = this.siteBaseUrl || process.env.JIRA_SITE_URL;
    if (!base) return undefined;
    return `${base.replace(/\/$/, '')}/browse/${key}`;
  }

  async resolveDefaultProjectKey(): Promise<string> {
    if (process.env.JIRA_PROJECT_KEY?.trim()) {
      return process.env.JIRA_PROJECT_KEY.trim();
    }

    const res = await this.client.requestApp('/rest/api/3/project/search?maxResults=5');
    if (!res.ok) {
      throw new Error(`Unable to discover Jira project key (HTTP ${res.status}). Set JIRA_PROJECT_KEY.`);
    }
    const data = (await res.json()) as { values?: Array<{ key?: string }> };
    const firstKey = data.values?.[0]?.key;
    if (!firstKey) {
      throw new Error('No accessible Jira projects found on this site. Create a Jira project or set JIRA_PROJECT_KEY.');
    }
    return firstKey;
  }

  async createFeedbackIssue(
    feedback: CustomerFeedbackPayload,
    options?: { projectKey?: string; issueTypeName?: string }
  ): Promise<CreatedJiraIssue> {
    const projectKey = options?.projectKey || (await this.resolveDefaultProjectKey());
    const issueTypeName = options?.issueTypeName || process.env.JIRA_ISSUE_TYPE || 'Task';

    const areaLabel = `area-${sanitizeLabel(feedback.productArea) || 'general'}`;
    const labels = Array.from(
      new Set([PREFLIGHT_LABEL, CUSTOMER_FEEDBACK_LABEL, areaLabel])
    );

    const payload = {
      fields: {
        project: { key: projectKey },
        summary: `[Feedback][${feedback.productArea}] ${feedback.title}`.slice(0, 240),
        description: buildJiraFeedbackAdf(feedback),
        issuetype: { name: issueTypeName },
        labels,
      },
    };

    const res = await this.client.requestApp('/rest/api/3/issue', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to create Jira issue (HTTP ${res.status}): ${errText.slice(0, 300)}`);
    }

    const created = (await res.json()) as CreatedJiraIssue;

    // Best-effort: also preserve structured feedback as a Jira Issue Property
    try {
      await this.client.requestApp(
        `/rest/api/3/issue/${created.key}/properties/preflight-feedback`,
        {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(feedback),
        }
      );
    } catch {
      // Non-fatal: feedback is also persisted in issue description and Forge KVS
    }

    return created;
  }

  async fetchIssue(issueIdOrKey: string): Promise<{
    id: string;
    key: string;
    fields: {
      summary?: string;
      description?: unknown;
      labels?: string[];
      components?: Array<{ name?: string }>;
      priority?: { name?: string };
      status?: { name?: string };
      issuetype?: { name?: string; subtask?: boolean };
      project?: { key?: string };
      created?: string;
      updated?: string;
    };
  }> {
    const res = await this.client.requestApp(
      `/rest/api/3/issue/${encodeURIComponent(issueIdOrKey)}?fields=summary,description,labels,components,priority,status,issuetype,project,created,updated`
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch Jira issue ${issueIdOrKey} (HTTP ${res.status})`);
    }
    return (await res.json()) as {
      id: string;
      key: string;
      fields: {
        summary?: string;
        description?: unknown;
        labels?: string[];
        components?: Array<{ name?: string }>;
        priority?: { name?: string };
        status?: { name?: string };
        issuetype?: { name?: string; subtask?: boolean };
        project?: { key?: string };
        created?: string;
        updated?: string;
      };
    };
  }

  async fetchFeedbackProperty(issueKey: string): Promise<CustomerFeedbackPayload | null> {
    try {
      const res = await this.client.requestApp(
        `/rest/api/3/issue/${encodeURIComponent(issueKey)}/properties/preflight-feedback`
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { value?: CustomerFeedbackPayload };
      return body?.value ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves bounded candidate related Jira issues using POST /rest/api/3/search/jql
   * (current Jira Cloud enhanced search API with explicit fields).
   */
  async retrieveRelatedContext(
    projectKey: string,
    currentIssueKey: string,
    feedback: CustomerFeedbackPayload,
    currentLabels: string[] = [],
    currentComponents: string[] = []
  ): Promise<JiraContextResult> {
    const checkedAt = new Date().toISOString();
    try {
      const terms = extractSearchTerms(feedback);
      const clauses: string[] = [];

      if (terms.length > 0) {
        const textQuery = terms.map((t) => `text ~ "${escapeJqlTerm(t)}"`).join(' OR ');
        clauses.push(`(${textQuery})`);
      }

      const areaLabel = `area-${sanitizeLabel(feedback.productArea)}`;
      if (areaLabel !== 'area-') {
        clauses.push(`labels = "${escapeJqlTerm(areaLabel)}"`);
      }

      const filterExpr = clauses.length > 0 ? `AND (${clauses.join(' OR ')})` : '';
      const jql = `project = "${escapeJqlTerm(projectKey)}" AND key != "${escapeJqlTerm(currentIssueKey)}" ${filterExpr} ORDER BY updated DESC`;

      const res = await this.client.requestApp('/rest/api/3/search/jql', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jql,
          maxResults: 10,
          fields: [
            'summary',
            'status',
            'issuetype',
            'priority',
            'labels',
            'components',
            'description',
            'resolution',
            'updated',
          ],
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        return {
          status: {
            availability: 'unavailable',
            reason: `Jira JQL search returned HTTP ${res.status}: ${truncateText(errText, 160)}`,
            itemCount: 0,
            checkedAt,
          },
          relatedIssues: [],
          components: currentComponents,
          labels: currentLabels,
        };
      }

      const data = (await res.json()) as {
        issues?: Array<{
          id: string;
          key: string;
          fields?: {
            summary?: string;
            status?: { name?: string };
            issuetype?: { name?: string };
            priority?: { name?: string };
            labels?: string[];
            components?: Array<{ name?: string }>;
            description?: unknown;
            resolution?: { name?: string } | null;
            updated?: string;
          };
        }>;
      };

      const relatedIssues: JiraContextIssue[] = (data.issues ?? []).map((issue) => ({
        key: issue.key,
        id: issue.id,
        summary: issue.fields?.summary ?? '(No summary)',
        status: issue.fields?.status?.name ?? 'Unknown',
        issueType: issue.fields?.issuetype?.name,
        priority: issue.fields?.priority?.name,
        labels: issue.fields?.labels ?? [],
        components: (issue.fields?.components ?? [])
          .map((c) => c.name)
          .filter((n): n is string => Boolean(n)),
        descriptionSnippet: truncateText(
          redactSensitiveText(extractTextFromAdf(issue.fields?.description)),
          320
        ),
        resolution: issue.fields?.resolution?.name,
        updatedAt: issue.fields?.updated,
        url: this.buildIssueUrl(issue.key),
      }));

      return {
        status: {
          availability: 'available',
          itemCount: relatedIssues.length,
          checkedAt,
        },
        relatedIssues,
        components: currentComponents,
        labels: currentLabels,
      };
    } catch (error) {
      return {
        status: {
          availability: 'unavailable',
          reason:
            error instanceof Error
              ? `Jira context retrieval error: ${error.message}`
              : 'Jira context retrieval failed unexpectedly.',
          itemCount: 0,
          checkedAt,
        },
        relatedIssues: [],
        components: currentComponents,
        labels: currentLabels,
      };
    }
  }

  async addDecisionComment(issueKey: string, commentText: string): Promise<boolean> {
    try {
      const res = await this.client.requestApp(
        `/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            body: {
              type: 'doc',
              version: 1,
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: commentText }],
                },
              ],
            },
          }),
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  async createSubtask(
    parentIssueKey: string,
    projectKey: string,
    summary: string,
    description: string
  ): Promise<string | null> {
    try {
      const res = await this.client.requestApp('/rest/api/3/issue', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            project: { key: projectKey },
            parent: { key: parentIssueKey },
            summary: summary.slice(0, 240),
            issuetype: { name: 'Subtask' },
            labels: [PREFLIGHT_LABEL, 'preflight-subtask'],
            description: {
              type: 'doc',
              version: 1,
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: description }],
                },
              ],
            },
          },
        }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { key?: string };
      return body.key ?? null;
    } catch {
      return null;
    }
  }
}
