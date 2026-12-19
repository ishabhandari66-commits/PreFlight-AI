
const assert = require('assert');

const {
  adaptJiraInput
} = require('../adapters/jiraInputAdapter');

const {
  runAnalysis
} = require('../runAnalysis');

const jiraIssue = {
  issueKey: 'PAY-123',
  summary: 'Payment gateway failure',
  description: 'Customers cannot complete payments.',
  status: 'Open',
  issueType: 'Bug',
  priority: 'High',
  labels: ['payment'],
  components: [
    { name: 'Payment Service' }
  ],
  comments: []
};

// Convert Jira data into analysis input.
const input = adaptJiraInput(jiraIssue);

// Run the analysis pipeline.
const result = runAnalysis(input);

// Verify the pipeline output.
assert.strictEqual(result.feedbackId, 'PAY-123');
assert.strictEqual(result.category, 'Bug');
assert.ok(result.feasibility);
assert.ok(result.risk);
assert.ok(Array.isArray(result.historicalMatches));
assert.ok(Array.isArray(result.recommendedTests));
assert.strictEqual(typeof result.prompt, 'string');

console.log('All Jira analysis integration tests passed!');
