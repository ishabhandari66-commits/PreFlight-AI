
/**
 * Analyses possible risks and code impact
 * based on the supplied project context.
 */

function analyzeRisk(proposal, context = {}) {
  const risks = [];
  const affectedModules = [];

  // Check whether the proposal is provided.
  if (!proposal || proposal.trim() === '') {
    return {
      riskLevel: 'Unknown',
      risks: ['No proposal was provided.'],
      affectedModules: [],
      recommendation: 'Provide a valid proposal.'
    };
  }

  // Identify modules that may be affected.
  if (
    Array.isArray(context.affectedModules) &&
    context.affectedModules.length > 0
  ) {
    affectedModules.push(...context.affectedModules);
  } else {
    risks.push('Affected modules have not been identified.');
  }

  // Check database impact.
  if (context.databaseChanges === true) {
    risks.push('Database changes may affect existing data.');
  }

  // Check API impact.
  if (context.apiChanges === true) {
    risks.push('API changes may affect connected services.');
  }

  // Check security impact.
  if (context.securityImpact === true) {
    risks.push('Security review may be required.');
  }

  // Check whether impact information is missing.
  const impactInformationMissing =
    typeof context.databaseChanges !== 'boolean' ||
    typeof context.apiChanges !== 'boolean' ||
    typeof context.securityImpact !== 'boolean';

  // Determine overall risk level.
  let riskLevel;

  if (impactInformationMissing) {
    riskLevel = 'Unknown';
    risks.push('Some impact information is unavailable.');
  } else if (risks.length >= 3) {
    riskLevel = 'High';
  } else if (risks.length >= 1) {
    riskLevel = 'Medium';
  } else {
    riskLevel = 'Low';
  }

  // Provide a recommendation.
  let recommendation;

  if (riskLevel === 'High') {
    recommendation =
      'Conduct a detailed review before implementation.';
  } else if (riskLevel === 'Medium') {
    recommendation =
      'Review the identified risks and test affected areas.';
  } else if (riskLevel === 'Unknown') {
    recommendation =
      'Gather missing impact information before assessing risk.';
  } else {
    recommendation =
      'Proceed with normal testing and code review.';
  }

  return {
    riskLevel,
    risks,
    affectedModules,
    recommendation
  };
}

module.exports = {
  analyzeRisk
};
