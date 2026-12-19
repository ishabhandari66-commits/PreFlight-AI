import { createFeedbackRecord } from './feedbackSchema.js';
import { validateFeedback } from './feedbackValidation.js';
import { detectDuplicate, registerFeedbackFingerprint } from './duplicateDetector.js';
import { saveFeedback } from './feedbackRepository.js';
import { fetchJiraFeedback } from './intake/sources/jiraSource.js';
import { fetchJsmFeedback } from './intake/sources/jsmSource.js';
import { fetchJpdFeedback } from './intake/sources/jpdSource.js';
import { normalizeExternalFeedback } from './intake/sources/externalSource.js';
export async function processFeedback(input) {
  // 1. Create the standard feedback record
  const feedback = createFeedbackRecord(input);

  // 2. Validate the record
  const validation = validateFeedback(feedback);

  if (!validation.valid) {
    return {
      success: false,
      status: 'invalid',
      errors: validation.errors
    };
  }

  // 3. Check for duplicate content
  const duplicate = await detectDuplicate(feedback);

  if (duplicate.isDuplicate) {
    return {
      success: false,
      status: 'duplicate',
      originalFeedbackId: duplicate.originalFeedbackId
    };
  }

  // 4. Save the feedback
  const saved = await saveFeedback(feedback);

  if (saved.duplicate) {
    return {
      success: false,
      status: 'duplicate',
      originalFeedbackId: saved.feedbackId
    };
  }

  // 5. Register the content fingerprint
  await registerFeedbackFingerprint(feedback);

  return {
    success: true,
    status: 'received',
    feedbackId: feedback.feedbackId,
    source: feedback.source
  };
 
}
 export async function intakeJiraIssue(issueKey) {
  const feedback = await fetchJiraFeedback(issueKey);
  return await processFeedback(feedback);
}
export async function intakeJsmRequest(issueKey) {
  const feedback = await fetchJsmFeedback(issueKey);
  return await processFeedback(feedback);
}
export async function intakeJpdIdea(issueKey) {
  const feedback = await fetchJpdFeedback(issueKey);
  return await processFeedback(feedback);
}
export async function intakeExternalFeedback(payload) {
  const feedback = normalizeExternalFeedback(payload);
  return await processFeedback(feedback);
}