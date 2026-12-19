
const assert = require('assert');

const {
  validateAnalysis
} = require('../validation/validateAnalysis');

const validResponse = JSON.stringify({
  status: 'assessment_ready',

  originalFeedback: {
    feedbackId: 'fb-2026-104',
    source: 'product-feedback-form',
    productArea: 'checkout',
    title: 'Payment deducted but order failed',
    description: 'Payment succeeds but order creation fails.',
    stepsToReproduce: ['Submit payment'],
    severity: 'high',
    createdAt: '2026-12-16T09:15:00.000Z'
  },

  sourcesConsulted: {
    jira: 'available',
    confluence: 'available',
    bitbucket: 'unavailable'
  },

  errorMessage: null,

  assessment: {
    issueKey: 'PAY-104',
    status: 'assessment_ready',
    generatedAt: '2026-12-16T09:18:00.000Z',

    problem: {
      summary: 'Payment succeeds but order creation fails.',
      category: 'Bug',
      severity: 'high',

      feasibility: {
        status: 'possibly_solvable',
        reason: 'More repository information is needed.',
        assumptions: ['Payment and order creation are separate.'],
        unknowns: ['Exact transaction handling is unknown.']
      },

      affectedComponents: [
        {
          name: 'Checkout Service',
          confidence: 'Likely',
          evidence: 'Checkout failures are reported.'
        }
      ],

      unknowns: ['Confirm retry behavior.']
    },

    solutions: [
      {
        id: 'option-1',
        description: 'Add idempotency checks.',
        benefits: ['Reduces duplicate payment attempts.'],
        affectedFiles: ['src/services/checkoutService.ts'],
        dependencies: ['payment-gateway-client'],
        risks: ['Incorrect key handling may reject valid retries.'],
        effort: 'medium',
        tests: ['Test repeated checkout requests.'],
        evidence: [
          {
            label: 'Inferred from the reported failure.',
            confidence: 'Likely'
          }
        ]
      }
    ],

    historicalMatches: [
      {
        issueKey: 'PAY-081',
        title: 'Checkout spinner stuck',
        outcome: 'Partially successful',
        summary: 'Timeout changes helped partially.',
        provenanceType: 'human-confirmed',
        recordedAt: '2026-11-20T14:00:00.000Z'
      }
    ],

    recommendation: {
      optionId: 'option-1',
      rationale: 'Idempotency checks address retry safety.',
      evidence: [
        {
          label: 'Supported by historical issue PAY-081.',
          confidence: 'Likely'
        }
      ]
    }
  }
});

// Test 1: Valid response
const result1 = validateAnalysis(validResponse);
assert.strictEqual(result1.valid, true);
assert.deepStrictEqual(result1.errors, []);
console.log('Test 1 passed: Valid panel response');

// Test 2: Invalid JSON
const result2 = validateAnalysis('{invalid json}');
assert.strictEqual(result2.valid, false);
console.log('Test 2 passed: Invalid JSON');

// Test 3: Invalid source availability
const invalidSource = JSON.parse(validResponse);
invalidSource.sourcesConsulted.jira = 'missing';

const result3 = validateAnalysis(JSON.stringify(invalidSource));
assert.strictEqual(result3.valid, false);
assert.ok(result3.errors.includes('Invalid jira source availability.'));
console.log('Test 3 passed: Invalid source availability');

// Test 4: Invalid feasibility status
const invalidFeasibility = JSON.parse(validResponse);
invalidFeasibility.assessment.problem.feasibility.status = 'unknown';

const result4 = validateAnalysis(JSON.stringify(invalidFeasibility));
assert.strictEqual(result4.valid, false);
assert.ok(result4.errors.includes('Invalid feasibility status.'));
console.log('Test 4 passed: Invalid feasibility status');

// Test 5: Invalid affected component
const invalidComponent = JSON.parse(validResponse);
invalidComponent.assessment.problem.affectedComponents[0].confidence = 'Maybe';

const result5 = validateAnalysis(JSON.stringify(invalidComponent));
assert.strictEqual(result5.valid, false);
assert.ok(result5.errors.includes('Affected components have an invalid structure.'));
console.log('Test 5 passed: Invalid affected component');

// Test 6: Invalid historical outcome
const invalidHistory = JSON.parse(validResponse);
invalidHistory.assessment.historicalMatches[0].outcome = 'Unknown result';

const result6 = validateAnalysis(JSON.stringify(invalidHistory));
assert.strictEqual(result6.valid, false);
assert.ok(result6.errors.includes('Historical match 1 has invalid outcome.'));
console.log('Test 6 passed: Invalid historical outcome');

// Test 7: Missing recommendation
const missingRecommendation = JSON.parse(validResponse);
delete missingRecommendation.assessment.recommendation;

const result7 = validateAnalysis(JSON.stringify(missingRecommendation));
assert.strictEqual(result7.valid, false);
assert.ok(result7.errors.includes('Recommendation must be an object.'));
console.log('Test 7 passed: Missing recommendation');

// Test 8: Empty response
const result8 = validateAnalysis('');
assert.strictEqual(result8.valid, false);
console.log('Test 8 passed: Empty response');

console.log('\nAll validation tests passed!');
