
const assert = require('assert');

const {
  runAnalysis
} = require('../runAnalysis');

const input = {
  feedback: {
    feedbackId: 'FB-001',
    source: 'jira',
    title: 'Payment gateway failure',
    description: 'Customers cannot complete payments.',
    category: 'bug',
    severity: 'high',
    createdAt: '2026-12-17T10:00:00Z',
    jiraIssueKey: 'PAY-123'
  },
  engineeringContext: {
    issue: {
      issueKey: 'PAY-123',
      components: [
        { name: 'Payment Service' }
      ]
    },
    bitbucket: {
      available: false
    }
  },
  historicalContext: {
    relatedIssues: [
      {
        issueKey: 'PAY-100',
        description: 'Payment gateway failure'
      }
    ]
  }
};

// Test 1: Pipeline should execute.
const result = runAnalysis(input);

assert.ok(result);

// Test 2: Feedback ID should be returned.
assert.strictEqual(result.feedbackId, 'FB-001');

// Test 3: Classification should work.
assert.strictEqual(result.category, 'Bug');

// Test 4: Feasibility result should exist.
assert.ok(result.feasibility);

// Test 5: Risk analysis should exist.
assert.ok(result.risk);

// Test 6: Historical ranking should return results.
assert.ok(Array.isArray(result.historicalMatches));

// Test 7: Test recommendations should exist.
assert.ok(Array.isArray(result.recommendedTests));

// Test 8: AI prompt should be generated.
assert.strictEqual(typeof result.prompt, 'string');

// Test 9: Invalid input should throw an error.
assert.throws(() => runAnalysis({}));

console.log('All pipeline tests passed!');
