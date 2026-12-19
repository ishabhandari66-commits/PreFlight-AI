
const assert = require('assert');

const {
  adaptJiraInput
} = require('../adapters/jiraInputAdapter');

const jiraIssue = {
  issueKey: 'PAY-123',
  summary: 'Payment gateway failure',
  description: 'Customers cannot complete payments.',
  status: 'Open',
  issueType: 'Bug',
  priority: 'High',
  labels: ['payment', 'gateway'],
  components: [
    { name: 'Payment Service' }
  ],
  fixVersions: [],
  affectsVersions: [],
  comments: [
    { body: 'Timeout observed after deployment.' }
  ]
};

const result = adaptJiraInput(jiraIssue);

// Test 1: Feedback details.
assert.strictEqual(
  result.feedback.title,
  'Payment gateway failure'
);

// Test 2: Jira issue key.
assert.strictEqual(
  result.engineeringContext.issue.issueKey,
  'PAY-123'
);

// Test 3: Components.
assert.strictEqual(
  result.engineeringContext.issue.components[0].name,
  'Payment Service'
);

// Test 4: Comments.
assert.strictEqual(
  result.engineeringContext.issue.comments.length,
  1
);

// Test 5: Source availability.
assert.strictEqual(
  result.engineeringContext.confluence.available,
  false
);

// Test 6: Historical context.
assert.deepStrictEqual(
  result.historicalContext.relatedIssues,
  []
);

// Test 7: Invalid input.
assert.throws(
  () => adaptJiraInput(null)
);

console.log('All Jira input adapter tests passed!');
