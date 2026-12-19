import api, { route } from '@forge/api';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that',
  'have', 'has', 'are', 'was', 'were', 'when', 'where',
  'what', 'how', 'why', 'can', 'could', 'should',
  'customer', 'feedback', 'issue'
]);

function extractKeywords(text, limit = 5) {
  return [...new Set(
    (text || '')
      .toLowerCase()
      .match(/[a-z0-9]{4,}/g) || []
  )]
    .filter(word => !STOP_WORDS.has(word))
    .slice(0, limit);
}

function escapeJql(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export async function searchRelatedJiraIssues(issueContext) {
  if (!issueContext?.issueKey) {
    throw new Error('A valid Jira issue key is required.');
  }

  const projectKey = issueContext.issueKey.split('-')[0];

  const keywords = extractKeywords(
    `${issueContext.summary || ''} ${issueContext.description || ''}`
  );

  const conditions = [
    `project = "${escapeJql(projectKey)}"`,
    `key != "${escapeJql(issueContext.issueKey)}"`
  ];

  if (keywords.length > 0) {
    const textConditions = keywords.map(
      word => `text ~ "${escapeJql(word)}"`
    );

    conditions.push(`(${textConditions.join(' OR ')})`);
  } else {
    const labels = (issueContext.labels || [])
      .filter(Boolean)
      .slice(0, 3);

    if (labels.length > 0) {
      const labelValues = labels
        .map(label => `"${escapeJql(label)}"`);

      conditions.push(`labels in (${labelValues.join(', ')})`);
    } else {
      return {
        issueKey: issueContext.issueKey,
        relatedIssues: [],
        message: 'Not enough keywords or labels to search for related issues.'
      };
    }
  }

  const jql = conditions.join(' AND ');

  const response = await api.asUser().requestJira(
    route`/rest/api/3/search/jql`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        jql,
        maxResults: 10,
        fields: [
          'summary',
          'description',
          'status',
          'issuetype',
          'priority',
          'labels',
          'components',
          'created',
          'updated',
          'resolution'
        ]
      })
    }
  );

  if (!response.ok) {
    throw new Error(
      `Jira related-issue search failed: ${response.status}`
    );
  }

  const data = await response.json();

  return {
    issueKey: issueContext.issueKey,
    relatedIssues: (data.issues || []).map(issue => ({
      issueKey: issue.key,
      summary: issue.fields.summary || '',
      description: issue.fields.description || null,
      status: issue.fields.status?.name || 'Unknown',
      issueType: issue.fields.issuetype?.name || 'Unknown',
      priority: issue.fields.priority?.name || 'Unassigned',
      labels: issue.fields.labels || [],
      components: (issue.fields.components || []).map(
        component => component.name
      ),
      created: issue.fields.created,
      updated: issue.fields.updated,
      resolution: issue.fields.resolution?.name || null
    }))
  };
}