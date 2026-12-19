
const assert = require('assert');

const {
  recommendTests
} = require('../testing/recommendTests');

// Test 1: Database changes
const result1 = recommendTests({
  databaseChanges: true
});

assert(result1.includes('Database tests'));

// Test 2: API changes
const result2 = recommendTests({
  apiChanges: true
});

assert(result2.includes('API integration tests'));

// Test 3: UI changes
const result3 = recommendTests({
  uiChanges: true
});

assert(result3.includes('UI tests'));

// Test 4: Security changes
const result4 = recommendTests({
  securityImpact: true
});

assert(result4.includes('Security tests'));

// Test 5: Performance changes
const result5 = recommendTests({
  performanceChanges: true
});

assert(result5.includes('Performance tests'));

// Test 6: No specific changes
const result6 = recommendTests({});

assert(
  result6.includes('General regression tests')
);

console.log('All test recommendation tests passed!');
