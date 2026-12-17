
const assert = require('assert');

const {
  compareSolutions
} = require('../comparison/compareSolutions');

// Test 1: Solution A should score higher.
const result1 = compareSolutions(
  {
    benefit: 9,
    effort: 3,
    time: 4,
    complexity: 3
  },
  {
    benefit: 6,
    effort: 7,
    time: 8,
    complexity: 7
  }
);

assert.strictEqual(result1.recommendation, 'Solution A');

// Test 2: Solution B should score higher.
const result2 = compareSolutions(
  {
    benefit: 5,
    effort: 8,
    time: 8,
    complexity: 8
  },
  {
    benefit: 9,
    effort: 2,
    time: 3,
    complexity: 2
  }
);

assert.strictEqual(result2.recommendation, 'Solution B');

// Test 3: Both solutions have equal scores.
const result3 = compareSolutions(
  {
    benefit: 8,
    effort: 4,
    time: 5,
    complexity: 4
  },
  {
    benefit: 8,
    effort: 4,
    time: 5,
    complexity: 4
  }
);

assert.strictEqual(
  result3.recommendation,
  'Both solutions are equally suitable'
);

// Test 4: Invalid ratings should produce an error.
assert.throws(() => {
  compareSolutions(
    {
      benefit: 12,
      effort: 3,
      time: 4,
      complexity: 3
    },
    {
      benefit: 6,
      effort: 7,
      time: 8,
      complexity: 7
    }
  );
});

console.log('All comparison tests passed!');
