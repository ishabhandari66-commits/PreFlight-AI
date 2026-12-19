
function adaptPanelOutput(input, analysisResult, validatedAIResponse) {
  if (!input || !input.feedback) {
    throw new Error('Valid analysis input is required.');
  }

  if (!analysisResult) {
    throw new Error('Analysis result is required.');
  }

  // Only accept an AI response that has passed validation.
  if (
    !validatedAIResponse ||
    validatedAIResponse.valid !== true ||
    !validatedAIResponse.data
  ) {
    throw new Error('A validated AI response is required.');
  }

  const feedback = input.feedback;
  const jiraIssue = input.engineeringContext?.issue || {};

  const panelData = validatedAIResponse.data;

  // Keep the original feedback from the actual input.
  return {
    ...panelData,

    originalFeedback: {
      feedbackId: feedback.feedbackId || '',
      source: feedback.source || 'jira',
      productArea: feedback.productArea || '',
      title: feedback.title || '',
      description: feedback.description || '',
      stepsToReproduce: feedback.stepsToReproduce || [],
      severity: feedback.severity || 'Unknown',
      createdAt: feedback.createdAt || ''
    },

    // Keep the actual Jira issue key.
    assessment: {
      ...panelData.assessment,
      issueKey: jiraIssue.issueKey || panelData.assessment.issueKey
    }
  };
}

module.exports = {
  adaptPanelOutput
};
