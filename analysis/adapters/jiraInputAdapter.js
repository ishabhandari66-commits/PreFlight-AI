
function adaptJiraInput(jiraIssue, feedback = {}) {
  if (!jiraIssue || !jiraIssue.issueKey) {
    throw new Error('Valid Jira issue data is required.');
  }

  // Convert Member 1's flat Jira response into our analysis input.
  return {
    feedback: {
      feedbackId: feedback.feedbackId || jiraIssue.issueKey,
      source: feedback.source || 'jira',
      title: feedback.title || jiraIssue.summary || '',
      description: feedback.description || jiraIssue.description || '',
      category: feedback.category || 'Other',
      severity: feedback.severity || jiraIssue.priority || 'Unknown',
      createdAt: feedback.createdAt || jiraIssue.created || '',
      jiraIssueKey: jiraIssue.issueKey
    },

    engineeringContext: {
      issue: {
        issueKey: jiraIssue.issueKey,
        summary: jiraIssue.summary || '',
        description: jiraIssue.description || '',
        status: jiraIssue.status || 'Unknown',
        issueType: jiraIssue.issueType || 'Unknown',
        priority: jiraIssue.priority || 'Unassigned',
        labels: jiraIssue.labels || [],
        components: jiraIssue.components || [],
        fixVersions: jiraIssue.fixVersions || [],
        affectsVersions: jiraIssue.affectsVersions || [],
        comments: jiraIssue.comments || []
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
}

module.exports = {
  adaptJiraInput
};
