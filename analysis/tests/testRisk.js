
const assert = require('assert');

const {
  analyzeRisk
} = require('../risks/analyzeRisk');

// Test 1: High risk
const result1 = analyzeRisk('Modify payment system', {
  affectedModules: ['Payment', 'Database'],
  databaseChanges: true,
  apiChanges: true,
  securityImpact: true
});

assert.strictEqual(result1.riskLevel, 'High');

// Test 2: Medium risk
const result2 = analyzeRisk('Update user profile', {
  affectedModules: ['User Profile'],
  databaseChanges: true,
  apiChanges: false,
  securityImpact: false
});

assert.strictEqual(result2.riskLevel, 'Medium');

// Test 3: Low risk
const result3 = analyzeRisk('Update button text', {
  affectedModules: ['Dashboard'],
  databaseChanges: false,
  apiChanges: false,
  securityImpact: false
});

assert.strictEqual(result3.riskLevel, 'Low');

// Test 4: Missing proposal
const result4 = analyzeRisk('', {});

assert.strictEqual(result4.riskLevel, 'Unknown');

console.log('All risk analysis tests passed!');

