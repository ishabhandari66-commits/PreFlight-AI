
const assert = require('assert');

const {
  adaptPanelOutput
} = require('../adapters/panelOutputAdapter');

const {
  validateAnalysis
} = require('../validation/validateAnalysis');

const input = {
  feedback: {
    feedbackId: 'PAY-123',
    source: 'jira',
    title: 'Payment gateway failure',
    description: 'Customers cannot complete payments.',
    severity: 'High',
    createdAt: '2026-12-17'
  },
  engineeringContext: {
    issue: {
      issueKey: 'PAY-123'
    }
  }
};

const analysisResult = {
  category: 'Bug'
};

// Create a valid AI response.
const aiResponse = {
  status: 'assessment_ready',

  originalFeedback: {
    feedbackId: 'PAY-123',
    source: 'jira',
    productArea: 'Payments',
    title: 'Payment gateway failure',
    description: 'Customers cannot complete payments.',
    stepsToReproduce: [],
    severity: 'High',
    createdAt: '2026-12-17'
  },

  sourcesConsulted: {
    jira: 'available',
    confluence: 'unavailable',
    bitbucket: 'unavailable'
  },

  errorMessage: null,

  assessment: {
    issueKey: 'PAY-123',
    status: 'assessment_ready',
    generatedAt: '2026-12-17',

    problem: {
      summary: 'Payment gateway failure',
      category: 'Bug',
      severity: 'High',

      feasibility: {
        status: 'insufficient_information',
        reason: 'More engineering information is required.',
        assumptions: [],
        unknowns: [
          'Dependency availability is unknown.'
        ]
      },

      affectedComponents: [],
      unknowns: []
    },

    solutions: [],
    historicalMatches: [],

    recommendation: {
      optionId: '',
      rationale: 'No recommendation is available yet.',
      evidence: []
    }
  }
};

// Run the actual validator.
const validatedAIResponse = validateAnalysis(
  JSON.stringify(aiResponse)
);

// Test 1: AI response passes validation.
assert.strictEqual(
  validatedAIResponse.valid,
  true
);

// Adapt the validated response.
const result = adaptPanelOutput(
  input,
  analysisResult,
  validatedAIResponse
);

// Test 2: Feedback details.
assert.strictEqual(
  result.originalFeedback.title,
  'Payment gateway failure'
);

// Test 3: Feedback ID.
assert.strictEqual(
  result.originalFeedback.feedbackId,
  'PAY-123'
);

// Test 4: Jira issue key.
assert.strictEqual(
  result.assessment.issueKey,
  'PAY-123'
);

// Test 5: Source availability.
assert.strictEqual(
  result.sourcesConsulted.jira,
  'available'
);

// Test 6: Solutions remain an array.
assert.ok(
  Array.isArray(result.assessment.solutions)
);

// Test 7: Invalid AI response is rejected.
const invalidResponse = validateAnalysis('invalid JSON');

assert.throws(() =>
  adaptPanelOutput(
    input,
    analysisResult,
    invalidResponse
  )
);

// Test 8: Missing input is rejected.
assert.throws(() =>
  adaptPanelOutput(
    null,
    analysisResult,
    validatedAIResponse
  )
);

console.log('All panel output adapter tests passed!');
