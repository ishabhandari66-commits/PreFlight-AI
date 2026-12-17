
const assert = require('assert');

const {
  classifyProblem
} = require('../classification/classifyProblem');

// Test performance issue
assert.strictEqual(
  classifyProblem('The application is very slow'),
  'Performance'
);

// Test UI/UX issue
assert.strictEqual(
  classifyProblem('The submit button is not visible'),
  'UI/UX'
);

// Test feature request
assert.strictEqual(
  classifyProblem('I need a new feature'),
  'Feature Request'
);

// Test documentation issue
assert.strictEqual(
  classifyProblem('The user guide is missing'),
  'Documentation'
);

// Test bug
assert.strictEqual(
  classifyProblem('The application crashes'),
  'Bug'
);

// Test other
assert.strictEqual(
  classifyProblem('Hello there'),
  'Other'
);

console.log('All classification tests passed!');
