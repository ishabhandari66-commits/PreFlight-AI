import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { adfToText } from './adfToText.js';

const resolver = new Resolver();

resolver.define('fetchIssueContext', async (req) => {
  try {
    // 1. Get the current Jira issue key
    const issueKey = req.context.extension.issue.key;

    if (!issueKey) {
      throw new Error('Jira issue key not found in context');
    }

    // 2. Fetch relevant Jira issue fields
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,issuetype,priority,labels,assignee,reporter,created,updated,components,fixVersions,versions`
    );

    // 3. Check whether Jira returned a successful response
    if (!response.ok) {
      throw new Error(`Jira API error: ${response.status}`);
    }

    const data = await response.json();
    const fields = data.fields;

    // 4. Fetch Jira issue comments
    let comments = [];

    try {
      const commentsResponse = await api.asUser().requestJira(
        route`/rest/api/3/issue/${issueKey}/comment?startAt=0&maxResults=100`
      );

      if (commentsResponse.ok) {
        const commentsData = await commentsResponse.json();

        comments = (commentsData.comments || []).map(comment => ({
          id: comment.id,
          author: comment.author?.displayName || 'Unknown',
          created: comment.created,
          updated: comment.updated,
          body: adfToText(comment.body).trim()
        }));
      } else {
        console.warn(
          'Could not fetch Jira comments:',
          commentsResponse.status
        );
      }
    } catch (error) {
      console.warn('Failed to retrieve Jira comments:', error);
    }

    // 5. Return structured issue information
    return {
      issueKey: data.key,

      summary: fields.summary || '',
      description: adfToText(fields.description).trim(),

      status: fields.status?.name || 'Unknown',
      issueType: fields.issuetype?.name || 'Unknown',
      priority: fields.priority?.name || 'Unassigned',

      labels: fields.labels || [],

      components: (fields.components || []).map(component => ({
        id: component.id,
        name: component.name,
        description: component.description || ''
      })),

      fixVersions: (fields.fixVersions || []).map(version => ({
        id: version.id,
        name: version.name,
        released: version.released,
        releaseDate: version.releaseDate || null
      })),

      affectsVersions: (fields.versions || []).map(version => ({
        id: version.id,
        name: version.name,
        released: version.released,
        releaseDate: version.releaseDate || null
      })),

      assignee: fields.assignee?.displayName || 'Unassigned',
      reporter: fields.reporter?.displayName || 'Unknown',

      created: fields.created,
      updated: fields.updated,

      comments
    };

  } catch (error) {
    console.error('Failed to fetch Jira issue context:', error);
    throw error;
  }
});

export const handler = resolver.getDefinitions();