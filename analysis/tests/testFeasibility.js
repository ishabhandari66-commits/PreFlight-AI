
const assert = require('assert');

const {
  assessFeasibility
} = require('../feasibility/assessFeasibility');

// Test 1: All required information is available.
const result1 = assessFeasibility('Add a search feature', {
  dependenciesAvailable: true,
  availableDevelopers: 3,
  technicalConstraints: []
});

assert.strictEqual(result1.status, 'Feasible');

// Test 2: Dependencies are unavailable.
const result2 = assessFeasibility('Add a payment feature', {
  dependenciesAvailable: false,
  availableDevelopers: 2,
  technicalConstraints: []
});

assert.strictEqual(result2.status, 'Needs Review');

// Test 3: No developers are available.
const result3 = assessFeasibility('Improve dashboard', {
  dependenciesAvailable: true,
  availableDevelopers: 0,
  technicalConstraints: []
});

assert.strictEqual(result3.status, 'Needs Review');

// Test 4: Proposal is missing.
const result4 = assessFeasibility('', {
  dependenciesAvailable: true,
  availableDevelopers: 2,
  technicalConstraints: []
});

assert.strictEqual(result4.status, 'Needs Review');

// Test 5: Project information is incomplete.
const result5 = assessFeasibility('Add a notification feature', {});

assert.strictEqual(result5.status, 'Needs Review');

console.log('All feasibility tests passed!');
