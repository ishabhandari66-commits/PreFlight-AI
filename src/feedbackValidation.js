import { FEEDBACK_SOURCES } from './feedbackSchema.js';

export function validateFeedback(feedback) {
  const errors = [];

  if (!feedback || typeof feedback !== 'object') {
    return {
      valid: false,
      errors: ['Feedback must be an object.']
    };
  }

  if (!feedback.feedbackId) {
    errors.push('Feedback ID is required.');
  }

  if (!Object.values(FEEDBACK_SOURCES).includes(feedback.source)) {
    errors.push('Invalid feedback source.');
  }

  if (
    !feedback.title?.trim() &&
    !feedback.description?.trim()
  ) {
    errors.push('Feedback title or description is required.');
  }

  if (
    feedback.stepsToReproduce &&
    !Array.isArray(feedback.stepsToReproduce)
  ) {
    errors.push('Steps to reproduce must be an array.');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
