
/**
 * Ranks historical Jira issues based on
 * their text similarity with new feedback.
 */

// Convert text into a set of lowercase words.
function getWords(text) {
  return new Set(
    text.toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(word => word.length > 0)
  );
}

// Calculate Jaccard similarity between two texts.
function calculateSimilarity(text1, text2) {
  const words1 = getWords(text1);
  const words2 = getWords(text2);

  const commonWords = [...words1].filter(
    word => words2.has(word)
  );

  const totalWords = new Set([...words1, ...words2]);

  if (totalWords.size === 0) {
    return 0;
  }

  return commonWords.length / totalWords.size;
}

// Rank historical issues by similarity.
function rankHistoricalIssues(feedback, historicalIssues) {
  if (!feedback || feedback.trim() === '') {
    throw new Error('Feedback cannot be empty.');
  }

  if (!Array.isArray(historicalIssues)) {
    throw new Error('Historical issues must be an array.');
  }

  const rankedIssues = historicalIssues.map(issue => {
    const similarity = calculateSimilarity(
      feedback,
      issue.description
    );

    return {
      ...issue,
      similarity: Number((similarity * 100).toFixed(2))
    };
  });

  // Sort from highest similarity to lowest.
  rankedIssues.sort(
    (a, b) => b.similarity - a.similarity
  );

  return rankedIssues;
}

module.exports = {
  rankHistoricalIssues
};
