import type {
  BitbucketContextCommit,
  BitbucketContextFile,
  BitbucketContextPR,
  CustomerFeedbackPayload,
  SourceStatusDetail,
} from '../shared/types';
import { redactSensitiveText, truncateText } from '../shared/privacy';

export interface BitbucketConfig {
  workspace?: string;
  repoSlug?: string;
  branch?: string;
  accessToken?: string;
}

export interface HttpFetcher {
  (url: string, init?: RequestInit): Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    text(): Promise<string>;
  }>;
}

export interface BitbucketContextResult {
  status: SourceStatusDetail;
  repository?: string;
  branch?: string;
  commitSha?: string;
  files: BitbucketContextFile[];
  pullRequests: BitbucketContextPR[];
  commits: BitbucketContextCommit[];
}

async function defaultForgeFetch(url: string, init?: RequestInit) {
  try {
    const forgeApi = await import('@forge/api');
    return (await forgeApi.fetch(url, init as never)) as unknown as {
      ok: boolean;
      status: number;
      json(): Promise<unknown>;
      text(): Promise<string>;
    };
  } catch {
    return fetch(url, init);
  }
}

function extractKeywords(feedback: CustomerFeedbackPayload): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'after',
    'before', 'into', 'have', 'gets', 'keeps', 'error', 'issue', 'problem',
  ]);
  return Array.from(
    new Set(
      `${feedback.productArea} ${feedback.title} ${feedback.description}`
        .toLowerCase()
        .replace(/[^a-z0-9\s/_-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !stop.has(t))
    )
  ).slice(0, 6);
}

/**
 * Strictly read-only Bitbucket Cloud REST v2 adapter.
 * Never performs mutating requests (no commits, no PR creation, no merges).
 * Respects permissions and explicitly reports unavailability when unconfigured or denied.
 */
export class BitbucketAdapter {
  constructor(
    private readonly fetcher: HttpFetcher = defaultForgeFetch,
    private readonly configOverride?: BitbucketConfig
  ) {}

  private resolveConfig(): BitbucketConfig {
    return {
      workspace: this.configOverride?.workspace ?? process.env.BITBUCKET_WORKSPACE,
      repoSlug: this.configOverride?.repoSlug ?? process.env.BITBUCKET_REPO_SLUG,
      branch: this.configOverride?.branch ?? process.env.BITBUCKET_BRANCH ?? 'main',
      accessToken: this.configOverride?.accessToken ?? process.env.BITBUCKET_ACCESS_TOKEN,
    };
  }

  private buildHeaders(accessToken?: string): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (accessToken?.trim()) {
      headers.Authorization = `Bearer ${accessToken.trim()}`;
    }
    return headers;
  }

  async retrieveRepositoryContext(
    feedback: CustomerFeedbackPayload
  ): Promise<BitbucketContextResult> {
    const checkedAt = new Date().toISOString();
    const cfg = this.resolveConfig();

    if (!cfg.workspace?.trim() || !cfg.repoSlug?.trim()) {
      return {
        status: {
          availability: 'unavailable',
          reason:
            'Bitbucket Cloud repository is not configured (set BITBUCKET_WORKSPACE and BITBUCKET_REPO_SLUG to enable read-only source context).',
          itemCount: 0,
          checkedAt,
        },
        files: [],
        pullRequests: [],
        commits: [],
      };
    }

    const workspace = cfg.workspace.trim();
    const repoSlug = cfg.repoSlug.trim();
    const branch = cfg.branch?.trim() || 'main';
    const repoFull = `${workspace}/${repoSlug}`;
    const headers = this.buildHeaders(cfg.accessToken);
    const keywords = extractKeywords(feedback);

    try {
      // 1. Verify read access & fetch latest commits on target branch
      const commitsUrl = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(
        workspace
      )}/${encodeURIComponent(repoSlug)}/commits/${encodeURIComponent(branch)}?pagelen=8`;

      const commitsRes = await this.fetcher(commitsUrl, { method: 'GET', headers });
      if (!commitsRes.ok) {
        return {
          status: {
            availability: 'unavailable',
            reason:
              commitsRes.status === 401 || commitsRes.status === 403
                ? `Bitbucket Cloud denied read access to ${repoFull} (HTTP ${commitsRes.status}). Verify read-only token permissions.`
                : `Bitbucket Cloud repository ${repoFull} could not be accessed (HTTP ${commitsRes.status}).`,
            itemCount: 0,
            checkedAt,
          },
          repository: repoFull,
          branch,
          files: [],
          pullRequests: [],
          commits: [],
        };
      }

      const commitsData = (await commitsRes.json()) as {
        values?: Array<{
          hash?: string;
          message?: string;
          date?: string;
          links?: { html?: { href?: string } };
        }>;
      };

      const commits: BitbucketContextCommit[] = (commitsData.values ?? [])
        .slice(0, 6)
        .map((c) => ({
          hash: (c.hash ?? '').slice(0, 12),
          message: truncateText(redactSensitiveText((c.message ?? '').trim()), 200),
          date: c.date,
          url: c.links?.html?.href,
        }));
      const latestSha = commits[0]?.hash;

      // 2. Fetch relevant pull requests (merged + open, read-only)
      const pullRequests: BitbucketContextPR[] = [];
      try {
        const prsUrl = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(
          workspace
        )}/${encodeURIComponent(repoSlug)}/pullrequests?state=MERGED&state=OPEN&pagelen=10`;
        const prsRes = await this.fetcher(prsUrl, { method: 'GET', headers });
        if (prsRes.ok) {
          const prsData = (await prsRes.json()) as {
            values?: Array<{
              id?: number;
              title?: string;
              state?: string;
              description?: string;
              updated_on?: string;
              links?: { html?: { href?: string } };
            }>;
          };

          const allPrs = (prsData.values ?? []).map((pr) => ({
            id: Number(pr.id ?? 0),
            title: pr.title ?? 'Untitled PR',
            state: pr.state ?? 'UNKNOWN',
            summary: truncateText(redactSensitiveText(pr.description ?? ''), 250),
            updatedAt: pr.updated_on,
            changedFiles: [] as string[],
            url: pr.links?.html?.href,
          }));

          // Prioritize PRs matching keywords, else keep top 3 most recent
          const matched = allPrs.filter((pr) => {
            const hay = `${pr.title} ${pr.summary}`.toLowerCase();
            return keywords.some((k) => hay.includes(k));
          });
          pullRequests.push(...(matched.length > 0 ? matched : allPrs).slice(0, 5));
        }
      } catch {
        // Non-fatal: continue with commits/files
      }

      // 3. Search matching repository files (read-only code search or tree fallback)
      const files: BitbucketContextFile[] = [];
      try {
        const searchTerm = keywords[0] || feedback.productArea;
        const searchUrl = `https://api.bitbucket.org/2.0/workspaces/${encodeURIComponent(
          workspace
        )}/search/code?search_query=${encodeURIComponent(
          `${searchTerm} repo:${repoSlug}`
        )}&pagelen=5`;

        const searchRes = await this.fetcher(searchUrl, { method: 'GET', headers });
        if (searchRes.ok) {
          const searchData = (await searchRes.json()) as {
            values?: Array<{
              file?: { path?: string; links?: { self?: { href?: string } } };
              content_matches?: Array<{
                lines?: Array<{ segments?: Array<{ text?: string }> }>;
              }>;
            }>;
          };

          for (const item of (searchData.values ?? []).slice(0, 5)) {
            const filePath = item.file?.path;
            if (!filePath) continue;
            const snippetLines = (item.content_matches ?? [])
              .flatMap((m) => m.lines ?? [])
              .map((line) => (line.segments ?? []).map((s) => s.text ?? '').join(''))
              .join('\n');

            files.push({
              path: filePath,
              repository: repoFull,
              branch,
              commitSha: latestSha,
              snippet: truncateText(
                redactSensitiveText(snippetLines || `Matched repository file: ${filePath}`),
                1200
              ),
              url: `https://bitbucket.org/${repoFull}/src/${branch}/${filePath}`,
            });
          }
        } else {
          // Fallback: list top-level src directory entries without fabricating paths
          const srcUrl = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(
            workspace
          )}/${encodeURIComponent(repoSlug)}/src/${encodeURIComponent(branch)}/?pagelen=10`;
          const srcRes = await this.fetcher(srcUrl, { method: 'GET', headers });
          if (srcRes.ok) {
            const srcData = (await srcRes.json()) as {
              values?: Array<{ path?: string; type?: string; links?: { html?: { href?: string } } }>;
            };
            for (const entry of (srcData.values ?? [])
              .filter((e) => e.type === 'commit_file' && e.path)
              .slice(0, 5)) {
              files.push({
                path: entry.path!,
                repository: repoFull,
                branch,
                commitSha: latestSha,
                snippet: `Repository file present on branch ${branch}`,
                url:
                  entry.links?.html?.href ||
                  `https://bitbucket.org/${repoFull}/src/${branch}/${entry.path}`,
              });
            }
          }
        }
      } catch {
        // Non-fatal: still report retrieved commits & PRs
      }

      return {
        status: {
          availability: 'available',
          itemCount: files.length + pullRequests.length + commits.length,
          checkedAt,
        },
        repository: repoFull,
        branch,
        commitSha: latestSha,
        files,
        pullRequests,
        commits,
      };
    } catch (error) {
      return {
        status: {
          availability: 'unavailable',
          reason:
            error instanceof Error
              ? `Bitbucket Cloud fetch error: ${error.message}`
              : 'Bitbucket Cloud could not be reached.',
          itemCount: 0,
          checkedAt,
        },
        repository: repoFull,
        branch,
        files: [],
        pullRequests: [],
        commits: [],
      };
    }
  }
}
