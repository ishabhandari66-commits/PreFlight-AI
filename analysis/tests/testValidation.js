
const assert = require('assert');
const { validateAnalysis } = require('../validation/validateAnalysis');

// Test 1: Valid AI response
const validResponse = JSON.stringify({
  category: 'Bug',
  problem: 'Login is not working.',
  reason: 'Users cannot access their accounts.'
});

const result1 = validateAnalysis(validResponse);

assert.strictEqual(result1.valid, true);
assert.deepStrictEqual(result1.errors, []);
console.log('Test 1 passed: Valid response');

// Test 2: Invalid JSON
const result2 = validateAnalysis('{invalid json}');

assert.strictEqual(result2.valid, false);
assert.strictEqual(result2.data, null);
console.log('Test 2 passed: Invalid JSON');

// Test 3: Invalid category
const invalidCategory = JSON.stringify({
  category: 'Complaint',
  problem: 'Login is not working.',
  reason: 'Users cannot access their accounts.'
});

const result3 = validateAnalysis(invalidCategory);

assert.strictEqual(result3.valid, false);
console.log('Test 3 passed: Invalid category');

// Test 4: Missing problem
const missingProblem = JSON.stringify({
  category: 'Bug',
  reason: 'The login page crashes.'
});

const result4 = validateAnalysis(missingProblem);

assert.strictEqual(result4.valid, false);
assert.ok(result4.errors.includes('Problem must be a non-empty string.'));
console.log('Test 4 passed: Missing problem');

// Test 5: Empty response
const result5 = validateAnalysis('');

assert.strictEqual(result5.valid, false);
console.log('Test 5 passed: Empty response');

console.log('\nAll validation tests passed!');
