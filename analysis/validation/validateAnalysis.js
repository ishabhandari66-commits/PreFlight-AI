
const validCategories = [
  'Bug',
  'Feature Request',
  'Performance',
  'UI/UX',
  'Documentation',
  'Other'
];

function validateAnalysis(aiResponse) {
  let data;

  // Step 1: Convert the AI's JSON string into a JavaScript object.
  try {
    data = JSON.parse(aiResponse);
  } catch (error) {
    return {
      valid: false,
      errors: ['AI response is not valid JSON.'],
      data: null
    };
  }

  const errors = [];

  // Step 2: Check whether the response is an object.
  if (
    data === null ||
    typeof data !== 'object' ||
    Array.isArray(data)
  ) {
    return {
      valid: false,
      errors: ['AI response must be a JSON object.'],
      data: null
    };
  }

  // Step 3: Check whether the category is valid.
  if (!validCategories.includes(data.category)) {
    errors.push('Invalid or missing category.');
  }

  // Step 4: Check whether problem is a non-empty string.
  if (
    typeof data.problem !== 'string' ||
    data.problem.trim() === ''
  ) {
    errors.push('Problem must be a non-empty string.');
  }

  // Step 5: Check whether reason is a non-empty string.
  if (
    typeof data.reason !== 'string' ||
    data.reason.trim() === ''
  ) {
    errors.push('Reason must be a non-empty string.');
  }

  // Step 6: Return the validation result.
  return {
    valid: errors.length === 0,
    errors: errors,
    data: errors.length === 0 ? data : null
  };
}

module.exports = { validateAnalysis };
