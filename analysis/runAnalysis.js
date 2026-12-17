
const {
  classifyProblem
} = require('./classification/classifyProblem');

const {
  assessFeasibility
} = require('./feasibility/assessFeasibility');

const {
  analyzeRisk
} = require('./risks/analyzeRisk');

const {
  rankHistoricalIssues
} = require('./history/rankHistoricalIssues');

const {
  recommendTests
} = require('./testing/recommendTests');

const {
  buildClassificationPrompt
} = require('./prompts/promptBuilder');

function runAnalysis(input) {
  if (!input || !input.feedback) {
    throw new Error('Valid feedback input is required.');
  }

  const feedback = input.feedback;
  const engineering = input.engineeringContext || {};
  const historical = input.historicalContext || {};

  // Combine feedback title and description.
  const feedbackText =
    `${feedback.title || ''} ${feedback.description || ''}`.trim();

  // 1. Classify the problem.
  const category = classifyProblem(feedbackText);

  // 2. Prepare project context.
  const context = {
    dependenciesAvailable: undefined,
    availableDevelopers: undefined,
    technicalConstraints: [],
    affectedModules:
      engineering.issue?.components?.map(
        component => component.name
      ) || [],
databaseChanges: undefined,
apiChanges: undefined,
uiChanges: undefined,
securityImpact: undefined,
    performanceChanges: category === 'Performance'
  };

  // 3. Assess feasibility.
  const feasibility = assessFeasibility(
    feedbackText,
    context
  );

  // 4. Analyse risks.
  const risk = analyzeRisk(
    feedbackText,
    context
  );

  // 5. Rank historical issues.
  const historicalIssues =
    historical.relatedIssues || [];

  const historicalMatches = rankHistoricalIssues(
    feedbackText,
    historicalIssues.map(issue => ({
      ...issue,
      description:
        issue.description || issue.summary || ''
    }))
  );

  // 6. Recommend tests.
  const tests = recommendTests(context);

  // 7. Build the AI prompt.
  const prompt = buildClassificationPrompt(input);

  return {
    feedbackId: feedback.feedbackId,
    category,
    feasibility,
    risk,
    historicalMatches,
    recommendedTests: tests,
    prompt
  };
}

module.exports = {
  runAnalysis
};
