
/**
 * Compares two proposed solutions.
 *
 * Each factor is rated from 1 to 10.
 * Higher benefit is better.
 * Lower effort, time and complexity are better.
 */

function compareSolutions(solutionA, solutionB) {
  // Calculate the score of one solution.
  function calculateScore(solution) {
    const factors = [
      solution.benefit,
      solution.effort,
      solution.time,
      solution.complexity
    ];

    // Check that all ratings are between 1 and 10.
    if (
      factors.some(
        value => typeof value !== 'number' ||
          value < 1 || value > 10
      )
    ) {
      throw new Error('All ratings must be between 1 and 10.');
    }

    // Benefit has a positive effect.
    // Effort, time and complexity reduce the score.
    return (
      solution.benefit * 0.4 +
      (11 - solution.effort) * 0.2 +
      (11 - solution.time) * 0.2 +
      (11 - solution.complexity) * 0.2
    );
  }

  const scoreA = calculateScore(solutionA);
  const scoreB = calculateScore(solutionB);

  let recommendation;

  if (scoreA > scoreB) {
    recommendation = 'Solution A';
  } else if (scoreB > scoreA) {
    recommendation = 'Solution B';
  } else {
    recommendation = 'Both solutions are equally suitable';
  }

  return {
    scoreA: Number(scoreA.toFixed(2)),
    scoreB: Number(scoreB.toFixed(2)),
    recommendation
  };
}

module.exports = {
  compareSolutions
};
