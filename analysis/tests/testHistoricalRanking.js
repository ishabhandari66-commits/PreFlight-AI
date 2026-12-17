
const assert = require('assert');

const {
  rankHistoricalIssues
} = require('../history/rankHistoricalIssues');

// Sample historical Jira issues.
const historicalIssues = [
  {
    id: 'BUG-101',
    description: 'Application crashes when opening profile'
  },
  {
    id: 'BUG-102',
    description: 'Dashboard loading is very slow'
  },
  {
    id: 'BUG-103',
    description: 'Profile page crashes when opened'
  }
];

// Test 1: Ranking should return all issues.
const result = rankHistoricalIssues(
  'Application crashes when opening profile',
  historicalIssues
);

assert.strictEqual(result.length, 3);

// Test 2: Results should be sorted by similarity.
assert(
  result[0].similarity >= result[1].similarity
);

assert(
  result[1].similarity >= result[2].similarity
);

// Test 3: Exact matching description should score 100.
assert.strictEqual(result[0].similarity, 100);

// Test 4: Empty feedback should throw an error.
assert.throws(() => {
  rankHistoricalIssues('', historicalIssues);
});

// Test 5: Invalid historical issues should throw an error.
assert.throws(() => {
  rankHistoricalIssues('Application crashes', 'invalid');
});

console.log('All historical ranking tests passed!');
