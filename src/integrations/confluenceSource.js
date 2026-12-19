import api, { route } from '@forge/api';

const MAX_RESULTS = 5;

// Extract useful search keywords from Jira feedback.
function extractKeywords(text) {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'this',
    'that', 'have', 'has', 'are', 'was', 'were',
    'customer', 'feedback', 'issue'
  ]);

  return [
    ...new Set(
      (text || '')
        .toLowerCase()
        .match(/[a-z0-9]{4,}/g) || []
    )
  ]
    .filter(word => !stopWords.has(word))
    .slice(0, 5);
}

// Convert Confluence HTML content into readable text.
function htmlToText(html = '') {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

// Search Confluence pages using Jira issue context.
export async function searchConfluencePages(issueContext) {
  if (!issueContext) {
    throw new Error('Issue context is required.');
  }

  const keywords = extractKeywords(
    `${issueContext.summary || ''} ${issueContext.description || ''}`
  );

  if (keywords.length === 0) {
    return {
      available: true,
      pages: [],
      message: 'Not enough keywords to search Confluence.'
    };
  }

  const cql = `type = page AND (${keywords
    .map(word => `text ~ "${word}"`)
    .join(' OR ')})`;

  const response = await api.asApp().requestConfluence(
    route`/wiki/rest/api/search?cql=${cql}&limit=${MAX_RESULTS}`,
    {
      headers: {
        Accept: 'application/json'
      }
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();

    console.error('Confluence search error:', {
      status: response.status,
      body: errorBody
    });

    throw new Error(
      `Confluence search failed: ${response.status}`
    );
  }

  const data = await response.json();

  const pages = (data.results || [])
    .map(page => ({
      pageId: page.content?.id || page.id,
      title: page.title || '',
      url: page._links?.webui || '',
      excerpt: page.excerpt || '',
      spaceName: page.resultGlobalContainer?.title || ''
    }))
    .filter(page => page.pageId);

  return {
    available: true,
    pages
  };
}

// Retrieve complete page content using Confluence REST API v2.
export async function fetchConfluencePage(pageId) {
  if (!pageId) {
    throw new Error('A valid Confluence page ID is required.');
  }

  const response = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`,
    {
      headers: {
        Accept: 'application/json'
      }
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();

    console.error('Confluence page retrieval error:', {
      pageId,
      status: response.status,
      body: errorBody
    });

    throw new Error(
      `Confluence page retrieval failed: ${response.status}`
    );
  }

  const page = await response.json();

  return {
    pageId: page.id,
    title: page.title || '',
    content: htmlToText(page.body?.storage?.value || ''),
    spaceName: page.spaceId || '',
    version: page.version?.number || page.version?.number || null,
    url: page._links?.webui || ''
  };
}