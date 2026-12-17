
/**
 * Builds an AI prompt to classify customer feedback.
 *
 * @param {string} feedback - Customer feedback.
 * @param {object} context - Available Jira and project information.
 * @returns {string} - Prompt for the AI model.
 */

function buildClassificationPrompt(feedback, context = {}) {
  return `
You are an engineering analysis assistant for PreFlight AI.

Your task is to analyse customer feedback and identify the type of problem.

CUSTOMER FEEDBACK:
${feedback}

AVAILABLE PROJECT CONTEXT:
${JSON.stringify(context, null, 2)}

Classify the feedback into ONE of these categories:
1. Bug
2. Feature Request
3. Performance
4. UI/UX
5. Documentation
6. Other

Return your response in the following JSON format:

{
  "category": "Bug",
  "problem": "Short description of the problem",
  "reason": "Reason for selecting this category"
}

IMPORTANT RULES:
- Use only the information provided.
- Do not invent missing details.
- If the feedback is unclear, classify it as Other.
- Keep the explanation short and clear.
- Return valid JSON only.
`;
}

module.exports = {
  buildClassificationPrompt
};
