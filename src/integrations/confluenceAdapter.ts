import type {
  ConfluenceContextPage,
  CustomerFeedbackPayload,
  SourceStatusDetail,
} from '../shared/types';
import { redactSensitiveText, truncateText } from '../shared/privacy';

export interface ConfluenceHttpResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface ConfluenceClient {
  requestApp(path: string, init?: RequestInit): Promise<ConfluenceHttpResponse>;
}

export class ForgeConfluenceClient implements ConfluenceClient {
  async requestApp(path: string, init?: RequestInit): Promise<ConfluenceHttpResponse> {
    const forgeApi = await import('@forge/api');
    const api = forgeApi.default;
    const trusted = forgeApi.assumeTrustedRoute(path);
    return api.asApp().requestConfluence(trusted, init as never) as unknown as ConfluenceHttpResponse;
  }
}

export interface ConfluenceContextResult {
  status: SourceStatusDetail;
  pages: ConfluenceContextPage[];
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCqlQuery(feedback: CustomerFeedbackPayload): string {
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'when']);
  const tokens = `${feedback.productArea} ${feedback.title}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w))
    .slice(0, 4);

  if (tokens.length === 0) {
    return 'type = "page" ORDER BY lastmodified DESC';
  }

  const textClauses = tokens
    .map((t) => `text ~ "${t.replace(/["\\]/g, '')}"`)
    .join(' OR ');

  return `type = "page" AND (${textClauses}) ORDER BY lastmodified DESC`;
}

export class ConfluenceAdapter {
  constructor(
    private readonly client: ConfluenceClient = new ForgeConfluenceClient(),
    private readonly siteBaseUrl?: string
  ) {}

  async retrieveRelevantDocs(
    feedback: CustomerFeedbackPayload,
    limit = 5
  ): Promise<ConfluenceContextResult> {
    const checkedAt = new Date().toISOString();

    try {
      const cql = buildCqlQuery(feedback);
      const path = `/wiki/rest/api/content/search?cql=${encodeURIComponent(cql)}&limit=${limit}&expand=space,version,body.excerpt`;
      const res = await this.client.requestApp(path);

      if (!res.ok) {
        const statusReason =
          res.status === 401 || res.status === 403
            ? `Confluence access not authorized for this installation (HTTP ${res.status}). Install app in Confluence or grant read:confluence-content.summary scope.`
            : res.status === 404
            ? 'Confluence Cloud is not enabled on this site or search endpoint is unavailable (HTTP 404).'
            : `Confluence search failed with HTTP ${res.status}.`;

        return {
          status: {
            availability: 'unavailable',
            reason: statusReason,
            itemCount: 0,
            checkedAt,
          },
          pages: [],
        };
      }

      const data = (await res.json()) as {
        results?: Array<{
          id?: string;
          title?: string;
          space?: { key?: string };
          version?: { when?: string };
          excerpt?: string;
          _links?: { webui?: string };
        }>;
      };

      const base = (this.siteBaseUrl || process.env.JIRA_SITE_URL || '').replace(/\/$/, '');

      const pages: ConfluenceContextPage[] = (data.results ?? []).map((item) => {
        const webui = item._links?.webui;
        const url = base && webui ? `${base}/wiki${webui.startsWith('/') ? '' : '/'}${webui}` : undefined;
        return {
          id: String(item.id ?? ''),
          title: item.title ?? 'Untitled Confluence Page',
          spaceKey: item.space?.key,
          excerpt: truncateText(redactSensitiveText(stripHtml(item.excerpt ?? '')), 500),
          lastUpdated: item.version?.when,
          url,
        };
      });

      return {
        status: {
          availability: 'available',
          itemCount: pages.length,
          checkedAt,
        },
        pages,
      };
    } catch (error) {
      return {
        status: {
          availability: 'unavailable',
          reason:
            error instanceof Error
              ? `Confluence unavailable: ${error.message}`
              : 'Confluence Cloud could not be reached.',
          itemCount: 0,
          checkedAt,
        },
        pages: [],
      };
    }
  }
}
