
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
  if (Array.isArray(context.affectedModules)) {
    affectedModules.push(...context.affectedModules);
  } else {
    risks.push('Affected modules have not been identified.');
  }

  // Check for database impact.
  if (context.databaseChanges === true) {
    risks.push('Database changes may affect existing data.');
  }

  // Check for API impact.
  if (context.apiChanges === true) {
    risks.push('API changes may affect connected services.');
  }

  // Check for security impact.
  if (context.securityImpact === true) {
    risks.push('Security review may be required.');
  }

  // Determine the overall risk level.
  let riskLevel;

  if (risks.length >= 3) {
    riskLevel = 'High';
  } else if (risks.length >= 1) {
    riskLevel = 'Medium';
  } else {
    riskLevel = 'Low';
  }

  return {
    riskLevel,
    risks,
    affectedModules,
    recommendation:
      riskLevel === 'High'
        ? 'Conduct a detailed review before implementation.'
        : riskLevel === 'Medium'
          ? 'Review the identified risks and test affected areas.'
          : 'Proceed with normal testing and code review.'
  };
}

module.exports = {
  analyzeRisk
};
