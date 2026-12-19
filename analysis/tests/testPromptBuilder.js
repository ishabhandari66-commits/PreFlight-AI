
const assert = require('assert');

const {
  buildClassificationPrompt
} = require('../prompts/promptBuilder');

// Sample standardized input from Member 1
const input = {
  feedback: {
    feedbackId: 'FB-001',
    source: 'jira',
    title: 'Payment gateway failure',
    description: 'Customers cannot complete payments.',
    category: 'bug',
    severity: 'high',
    createdAt: '2026-12-17T10:00:00Z',
    jiraIssueKey: 'PAY-123',
    jpdIdeaKey: null
  },
  engineeringContext: {
    issue: {
      issueKey: 'PAY-123',
      summary: 'Payment gateway timeout',
      status: 'Open',
      priority: 'High',
      labels: ['payment', 'gateway']
    },
    confluence: {
      available: false,
      documents: []
    },
    bitbucket: {
      available: false,
      repositories: [],
      pullRequests: [],
      recentChanges: []
    }
  },
  historicalContext: {
    relatedIssues: [],
    previousSolutions: []
  }
};

// Build the AI prompt
const prompt = buildClassificationPrompt(input);

// Test 1: Prompt should be generated
assert.strictEqual(typeof prompt, 'string');
assert.ok(prompt.length > 0);
console.log('Test 1 passed: Prompt generated');

// Test 2: Feedback should be included
assert.ok(prompt.includes('Payment gateway failure'));
console.log('Test 2 passed: Feedback included');

// Test 3: Engineering context should be included
assert.ok(prompt.includes('Payment gateway timeout'));
console.log('Test 3 passed: Engineering context included');

// Test 4: Historical context should be included
assert.ok(prompt.includes('historicalContext'));
console.log('Test 4 passed: Historical context included');

// Test 5: Expected output structure should be included
assert.ok(prompt.includes('"historicalMatches"'));
assert.ok(prompt.includes('"recommendation"'));
console.log('Test 5 passed: Expected output structure included');

console.log('\nAll prompt builder tests passed!');
