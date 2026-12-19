
/**
 * Assesses whether a proposed solution is feasible.
 *
 * Uses the project context provided as input.
 */

function assessFeasibility(proposal, context = {}) {
  const reasons = [];

  // Check whether the proposal is provided.
  if (!proposal || proposal.trim() === '') {
    return {
      status: 'Needs Review',
      reasons: ['No solution proposal was provided.']
    };
  }

  // Check whether required dependencies are available.
  if (context.dependenciesAvailable === false) {
    reasons.push('Required dependencies are not available.');
  }

  // Check for technical constraints.
  if (
    context.technicalConstraints &&
    context.technicalConstraints.length > 0
  ) {
    reasons.push('There are technical constraints to consider.');
  }

  // Check whether developers are available.
  if (context.availableDevelopers === 0) {
    reasons.push('No developers are currently available.');
  }

  // Decide the feasibility status.
  if (reasons.length > 0) {
    return {
      status: 'Needs Review',
      reasons: reasons
    };
  }

  // Missing information should not be treated as proof of feasibility.
  if (
    typeof context.dependenciesAvailable !== 'boolean' ||
    typeof context.availableDevelopers !== 'number' ||
    !Array.isArray(context.technicalConstraints)
  ) {
    return {
      status: 'Needs Review',
      reasons: ['Insufficient project information to assess feasibility.']
    };
  }

  return {
    status: 'Feasible',
    reasons: ['No blocking issues were identified from the supplied context.']
  };
}

module.exports = {
  assessFeasibility
};
