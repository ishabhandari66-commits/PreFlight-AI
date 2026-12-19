import api, { route } from '@forge/api';
import { adfToText } from '../../adfToText.js';
import { FEEDBACK_SOURCES } from '../../feedbackSchema.js';

export async function fetchJsmFeedback(issueKey) {
  if (!issueKey) {
    throw new Error('JSM request key is required.');
  }

  const response = await api.asUser().requestJira(
    route`/rest/servicedeskapi/request/${issueKey}`
  );

  if (!response.ok) {
    throw new Error(`JSM retrieval failed: ${response.status}`);
  }

  const request = await response.json();

  const fields = request.requestFieldValues || [];

  const summaryField = fields.find(
    field => field.fieldId === 'summary'
  );

  const descriptionField = fields.find(
    field => field.fieldId === 'description'
  );

  const descriptionValue =
    descriptionField?.value ??
    descriptionField?.renderedValue ??
    '';

  return {
    feedbackId: request.issueKey,
    source: FEEDBACK_SOURCES.JSM,

    sourceReference: {
      issueKey: request.issueKey,
      serviceDeskId: request.serviceDeskId,
      requestTypeId: request.requestTypeId
    },

    title: String(summaryField?.value || request.requestType?.name || ''),

    description:
      typeof descriptionValue === 'string'
        ? descriptionValue
        : adfToText(descriptionValue).trim(),

    productArea: request.serviceDesk?.projectName || '',

    category: request.requestType?.name || 'Other',

    severity: 'Unknown',

    customer: {
      id: request.reporter?.key || null,
      name: request.reporter?.displayName || null
    },

    stepsToReproduce: [],

    createdAt: request.createdDate?.iso8601 || ''
  };
}
