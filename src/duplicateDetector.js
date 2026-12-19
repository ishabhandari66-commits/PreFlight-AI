import { createHash } from 'node:crypto';
import { kvs } from '@forge/kvs';

const DUPLICATE_PREFIX = 'preflight-duplicate#';

function createFingerprint(feedback) {
  const normalizedText = [
    feedback.title || '',
    feedback.description || ''
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return createHash('sha256')
    .update(normalizedText)
    .digest('hex');
}

export async function detectDuplicate(feedback) {
  if (!feedback?.title && !feedback?.description) {
    throw new Error('Feedback content is required.');
  }

  const fingerprint = createFingerprint(feedback);
  const key = `${DUPLICATE_PREFIX}${fingerprint}`;

  const existing = await kvs.get(key);

  if (existing) {
    return {
      isDuplicate: true,
      originalFeedbackId: existing.feedbackId,
      fingerprint
    };
  }

  return {
    isDuplicate: false,
    originalFeedbackId: null,
    fingerprint
  };
}

export async function registerFeedbackFingerprint(feedback) {
  const fingerprint = createFingerprint(feedback);
  const key = `${DUPLICATE_PREFIX}${fingerprint}`;

  const existing = await kvs.get(key);

  if (existing) {
    return {
      registered: false,
      duplicate: true,
      originalFeedbackId: existing.feedbackId
    };
  }

  await kvs.set(key, {
    feedbackId: feedback.feedbackId,
    registeredAt: new Date().toISOString()
  });

  return {
    registered: true,
    duplicate: false
  };
}
