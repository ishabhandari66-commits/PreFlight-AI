
/**
 * Recommends tests based on the proposed code changes.
 */

function recommendTests(context = {}) {
  const recommendations = [];

  // Recommend database tests.
  if (context.databaseChanges === true) {
    recommendations.push('Database tests');
  }

  // Recommend API integration tests.
  if (context.apiChanges === true) {
    recommendations.push('API integration tests');
  }

  // Recommend UI tests.
  if (context.uiChanges === true) {
    recommendations.push('UI tests');
  }

  // Recommend security tests.
  if (context.securityImpact === true) {
    recommendations.push('Security tests');
  }

  // Recommend performance tests.
  if (context.performanceChanges === true) {
    recommendations.push('Performance tests');
  }

  // If no specific changes are identified.
  if (recommendations.length === 0) {
    recommendations.push('General regression tests');
  }

  return recommendations;
}

module.exports = {
  recommendTests
};

