
const assert = require('assert');

const {
  buildClassificationPrompt
} = require('../prompts/promptBuilder');

// Sample customer feedback
const feedback = 'The application crashes when I open my profile.';

// Sample project context
const context = {
  project: 'PreFlight AI',
  component: 'User Profile'
};

// Generate the prompt
const prompt = buildClassificationPrompt(feedback, context);

// Check whether the prompt contains the feedback
assert(prompt.includes(feedback));

// Check whether the prompt contains project context
assert(prompt.includes('PreFlight AI'));

// Check whether the prompt contains classification categories
assert(prompt.includes('Bug'));
assert(prompt.includes('Feature Request'));

console.log('All prompt builder tests passed!');
