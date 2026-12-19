export const FEEDBACK_SOURCES = Object.freeze({
  JIRA: 'jira',
  JSM: 'jira-service-management',
  JPD: 'jira-product-discovery',
  ATLASSIAN_FEEDBACK: 'atlassian-feedback',
  EXTERNAL: 'external'
});

export const FEEDBACK_STATUS = Object.freeze({
  RECEIVED: 'received',
  VALIDATED: 'validated',
  DUPLICATE: 'duplicate',
  PROCESSING: 'processing',
  COMPLETED: 'completed'
});

export function createFeedbackRecord(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Feedback must be a valid object.');
  }

  if (!input.feedbackId) {
    throw new Error('Feedback ID is required.');
  }

  if (!Object.values(FEEDBACK_SOURCES).includes(input.source)) {
    throw new Error('Unsupported feedback source.');
  }

  if (!input.title && !input.description) {
    throw new Error('Feedback must contain a title or description.');
  }

  return {
    feedbackId: String(input.feedbackId),

    source: input.source,

    sourceReference: {
      ...input.sourceReference
    },

    title: input.title || '',
    description: input.description || '',

    productArea: input.productArea || '',
    category: input.category || 'Other',
    severity: input.severity || 'Unknown',

    customer: {
      id: input.customer?.id || null,
      name: input.customer?.name || null
    },

    stepsToReproduce: Array.isArray(input.stepsToReproduce)
      ? input.stepsToReproduce
      : [],

    createdAt: input.createdAt || new Date().toISOString(),

    receivedAt: new Date().toISOString(),

    status: FEEDBACK_STATUS.RECEIVED
  };
}
