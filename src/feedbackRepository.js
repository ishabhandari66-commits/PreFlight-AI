import { kvs, WhereConditions } from '@forge/kvs';

const FEEDBACK_PREFIX = 'preflight-feedback#';

function getStorageKey(feedbackId) {
  return `${FEEDBACK_PREFIX}${encodeURIComponent(feedbackId)}`;
}

// Save a feedback record
export async function saveFeedback(feedback) {
  if (!feedback?.feedbackId) {
    throw new Error('Valid feedback ID is required.');
  }

  const key = getStorageKey(feedback.feedbackId);

  const existing = await kvs.get(key);

  if (existing) {
    return {
      saved: false,
      duplicate: true,
      feedbackId: feedback.feedbackId
    };
  }

  await kvs.set(key, feedback);

  return {
    saved: true,
    duplicate: false,
    feedbackId: feedback.feedbackId
  };
}

// Retrieve one feedback record
export async function getFeedback(feedbackId) {
  if (!feedbackId) {
    throw new Error('Feedback ID is required.');
  }

  return await kvs.get(getStorageKey(feedbackId));
}

// Retrieve multiple feedback records
export async function listFeedback(limit = 20) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 20);

  const result = await kvs
    .query()
    .where('key', WhereConditions.beginsWith(FEEDBACK_PREFIX))
    .limit(safeLimit)
    .getMany();

  return {
    feedback: (result.results || []).map(item => item.value),
    nextCursor: result.nextCursor || null
  };
}

// Delete one feedback record
export async function deleteFeedback(feedbackId) {
  if (!feedbackId) {
    throw new Error('Feedback ID is required.');
  }

  await kvs.delete(getStorageKey(feedbackId));

  return {
    deleted: true,
    feedbackId
  };
}
