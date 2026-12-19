import api, { route } from '@forge/api';
import { adfToText } from '../../adfToText.js';
import { FEEDBACK_SOURCES } from '../../feedbackSchema.js';

export async function fetchJpdFeedback(issueKey) {
  if (!issueKey) {
    throw new Error('JPD idea key is required.');
  }

  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,priority,created,reporter,labels,components`
  );

  if (!response.ok) {
    throw new Error(`JPD idea retrieval failed: ${response.status}`);
  }

  const idea = await response.json();
  const fields = idea.fields;

  return {
    feedbackId: idea.key,
    source: FEEDBACK_SOURCES.JPD,

    sourceReference: {
      issueKey: idea.key,
      product: 'Jira Product Discovery'
    },

    title: fields.summary || '',
    description: adfToText(fields.description).trim(),

    productArea: (fields.components || [])
      .map(component => component.name)
      .join(', '),

    category: 'Product Idea',
    severity: fields.priority?.name || 'Unknown',

    customer: {
      id: fields.reporter?.accountId || null,
      name: fields.reporter?.displayName || null
    },

    stepsToReproduce: [],

    createdAt: fields.created || ''
  };
}
