import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

resolver.define('fetchIssueContext', async (req) => {
  try {
    // Get the current Jira issue key
    const issueKey = req.context.extension.issue.key;

    // Fetch relevant issue fields from Jira
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,issuetype,priority,labels,assignee,reporter,created,updated`
    );

    // Check whether Jira returned a successful response
    if (!response.ok) {
      throw new Error(`Jira API error: ${response.status}`);
    }

    const data = await response.json();
    const fields = data.fields;

    // Return structured issue information
    return {
      issueKey: data.key,
      summary: fields.summary || '',
      description: fields.description || null,
      status: fields.status?.name || 'Unknown',
      issueType: fields.issuetype?.name || 'Unknown',
      priority: fields.priority?.name || 'Unassigned',
      labels: fields.labels || [],
      assignee: fields.assignee?.displayName || 'Unassigned',
      reporter: fields.reporter?.displayName || 'Unknown',
      created: fields.created,
      updated: fields.updated
    };

  } catch (error) {
    console.error('Failed to fetch Jira issue context:', error);
    throw error;
  }
});

export const handler = resolver.getDefinitions();
