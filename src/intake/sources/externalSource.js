import { randomUUID } from 'node:crypto';
import { FEEDBACK_SOURCES } from '../../feedbackSchema.js';

export function normalizeExternalFeedback(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('A valid feedback payload is required.');
  }

  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();

  if (!title && !description) {
    throw new Error('External feedback must contain a title or description.');
  }

  return {
    feedbackId: String(payload.feedbackId || randomUUID()),

    source: FEEDBACK_SOURCES.EXTERNAL,

    sourceReference: {
      externalId: payload.feedbackId || null,
      sourceName: payload.sourceName || 'External',
      sourceUrl: payload.sourceUrl || null
    },

    title,
    description,

    productArea: payload.productArea || '',
    category: payload.category || 'Other',
    severity: payload.severity || 'Unknown',

    customer: {
      id: payload.customer?.id || null,
      name: payload.customer?.name || null
    },

    stepsToReproduce: Array.isArray(payload.stepsToReproduce)
      ? payload.stepsToReproduce
      : [],

    createdAt: payload.createdAt || new Date().toISOString()
  };
}
