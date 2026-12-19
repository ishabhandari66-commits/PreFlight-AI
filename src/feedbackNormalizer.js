/**
 * Normalizes feedback from Jira issues and Atlassian Feedback
 * into one common structure for PreFlight AI analysis.
 */

function normalizeJiraFeedback(jiraIssue) {
  if (!jiraIssue || !jiraIssue.issueKey) {
    throw new Error('Valid Jira issue data is required.');
  }

  return {
    feedbackId: jiraIssue.issueKey,
    source: 'jira',

    title: jiraIssue.summary || '',
    description: jiraIssue.description || '',

    productArea: (jiraIssue.components || [])
      .map(component => component.name)
      .filter(Boolean)
      .join(', '),

    category: 'Other',
    severity: jiraIssue.priority || 'Unknown',

    stepsToReproduce: [],

    createdAt: jiraIssue.created || '',

    sourceReference: {
      jiraIssueKey: jiraIssue.issueKey,
      feedbackId: null,
      ideaId: null
    }
  };
}

function normalizeAtlassianFeedback(feedback) {
  if (!feedback) {
    throw new Error('Valid Atlassian Feedback data is required.');
  }

  const feedbackId = feedback.feedbackId || feedback.id;

  if (!feedbackId) {
    throw new Error('Atlassian Feedback ID is required.');
  }

  return {
    feedbackId: String(feedbackId),
    source: 'atlassian-feedback',

    title: feedback.title || '',
    description: feedback.description || '',

    productArea: feedback.productArea || '',

    category: feedback.category || 'Other',
    severity: feedback.severity || 'Unknown',

    stepsToReproduce: Array.isArray(feedback.stepsToReproduce)
      ? feedback.stepsToReproduce
      : [],

    createdAt: feedback.createdAt || '',

    sourceReference: {
      jiraIssueKey: feedback.jiraIssueKey || null,
      feedbackId: String(feedbackId),
      ideaId: feedback.ideaId || null
    }
  };
}

module.exports = {
  normalizeJiraFeedback,
  normalizeAtlassianFeedback
};