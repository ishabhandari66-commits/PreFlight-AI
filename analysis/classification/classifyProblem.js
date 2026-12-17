
/**
 * Classifies customer feedback into a problem category.
 *
 * This is a basic rule-based classifier.
 * Later, we can connect it to the AI model.
 */

function classifyProblem(feedback) {
  // Convert feedback to lowercase for easier comparison.
  const text = feedback.toLowerCase();

  // Check for performance-related keywords.
  if (
    text.includes('slow') ||
    text.includes('loading') ||
    text.includes('lag')
  ) {
    return 'Performance';
  }

  // Check for user interface issues.
  if (
    text.includes('button') ||
    text.includes('layout') ||
    text.includes('display')
  ) {
    return 'UI/UX';
  }

  // Check for feature requests.
  if (
    text.includes('add') ||
    text.includes('need') ||
    text.includes('feature')
  ) {
    return 'Feature Request';
  }

  // Check for documentation issues.
  if (
    text.includes('documentation') ||
    text.includes('guide') ||
    text.includes('manual')
  ) {
    return 'Documentation';
  }

   // Check for bugs.
  if (
    text.includes('crash') ||
    text.includes('error') ||
    text.includes('not working') ||
    text.includes('fails') ||
    text.includes('failure') ||
    text.includes('failed')
  ) {
    return 'Bug';
  }

  // If no keywords match, use Other.
  return 'Other';
}

module.exports = {
  classifyProblem
};
