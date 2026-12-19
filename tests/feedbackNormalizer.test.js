const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeJiraFeedback,
  normalizeAtlassianFeedback
} = require('../src/feedbackNormalizer.js');

test('normalizes Jira issue feedback', () => {
  const jiraIssue = {
    issueKey: 'PAY-123',
    summary: 'Payment failure',
    description: 'Customers cannot complete payments.',
    priority: 'High',
    created: '2026-12-18T10:00:00.000Z',
    components: [{ name: 'Payment Service' }]
  };

  const result = normalizeJiraFeedback(jiraIssue);

  assert.equal(result.feedbackId, 'PAY-123');
  assert.equal(result.source, 'jira');
  assert.equal(result.title, 'Payment failure');
  assert.equal(result.severity, 'High');
  assert.equal(result.productArea, 'Payment Service');
  assert.equal(result.sourceReference.jiraIssueKey, 'PAY-123');
});

test('normalizes Atlassian Feedback', () => {
  const feedback = {
    id: 'FB-101',
    title: 'Checkout is confusing',
    description: 'Users struggle to complete checkout.',
    productArea: 'Checkout',
    category: 'UI/UX',
    severity: 'Medium',
    stepsToReproduce: ['Open checkout', 'Try to pay'],
    createdAt: '2026-12-18T10:00:00.000Z',
    ideaId: 'IDEA-20'
  };

  const result = normalizeAtlassianFeedback(feedback);

  assert.equal(result.feedbackId, 'FB-101');
  assert.equal(result.source, 'atlassian-feedback');
  assert.equal(result.title, 'Checkout is confusing');
  assert.equal(result.category, 'UI/UX');
  assert.equal(result.sourceReference.ideaId, 'IDEA-20');
  assert.equal(result.stepsToReproduce.length, 2);
});

test('rejects Jira issue without an issue key', () => {
  assert.throws(
    () => normalizeJiraFeedback({ summary: 'Missing key' }),
    /Valid Jira issue data is required/
  );
});

test('rejects Atlassian Feedback without an ID', () => {
  assert.throws(
    () => normalizeAtlassianFeedback({ title: 'Missing ID' }),
    /Atlassian Feedback ID is required/
  );
});

test('both sources produce the same normalized field structure', () => {
  const jira = normalizeJiraFeedback({
    issueKey: 'PAY-123',
    summary: 'Payment issue'
  });

  const feedback = normalizeAtlassianFeedback({
    id: 'FB-101',
    title: 'Payment issue'
  });

  assert.deepEqual(
    Object.keys(jira).sort(),
    Object.keys(feedback).sort()
  );

  assert.deepEqual(
    Object.keys(jira.sourceReference).sort(),
    Object.keys(feedback.sourceReference).sort()
  );
});