import api, { route } from '@forge/api';
import { adfToText } from '../../adfToText.js';
import { FEEDBACK_SOURCES } from '../../feedbackSchema.js';

export async function fetchJiraFeedback(issueKey) {
  if (!issueKey) {
    throw new Error('Jira issue key is required.');
  }

  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,priority,components,created,reporter,labels`
  );

  if (!response.ok) {
    throw new Error(`Jira retrieval failed: ${response.status}`);
  }

  const issue = await response.json();
  const fields = issue.fields;

  return {
    feedbackId: issue.key,
    source: FEEDBACK_SOURCES.JIRA,

    sourceReference: {
      issueKey: issue.key
    },

    title: fields.summary || '',
    description: adfToText(fields.description).trim(),

    productArea: (fields.components || [])
      .map(component => component.name)
      .join(', '),

    category: 'Other',
    severity: fields.priority?.name || 'Unknown',

    customer: {
      id: fields.reporter?.accountId || null,
      name: fields.reporter?.displayName || null
    },

    labels: fields.labels || [],

    stepsToReproduce: [],

    createdAt: fields.created || ''
  };
}
