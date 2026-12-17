
const validWorkflowStatuses = [
  'feedback_received',
  'analysis_pending',
  'analysing',
  'assessment_ready',
  'human_review',
  'investigation_required',
  'solution_selected',
  'in_progress',
  'outcome_recorded',
  'analysis_failed'
];

const validConfidenceLevels = [
  'Confirmed',
  'Likely',
  'Unknown'
];

const validFeasibilityStatuses = [
  'solvable',
  'possibly_solvable',
  'insufficient_information',
  'not_currently_feasible'
];

const validSourceAvailability = [
  'available',
  'unavailable',
  'checking'
];

const validHistoricalOutcomes = [
  'Successful',
  'Failed',
  'Partially successful',
  'Reverted',
  'Not attempted',
  'Unknown'
];

const validProvenanceTypes = [
  'human-confirmed',
  'ai-inferred'
];

function isObject(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

function isStringArray(value) {
  return Array.isArray(value) &&
    value.every(item => typeof item === 'string');
}

function validateEvidenceArray(value) {
  return Array.isArray(value) &&
    value.every(item =>
      isObject(item) &&
      typeof item.label === 'string' &&
      validConfidenceLevels.includes(item.confidence) &&
      (item.url === undefined || typeof item.url === 'string')
    );
}

function validateAnalysis(aiResponse) {
  let data;

  try {
    data = JSON.parse(aiResponse);
  } catch (error) {
    return {
      valid: false,
      errors: ['AI response is not valid JSON.'],
      data: null
    };
  }

  const errors = [];

  if (!isObject(data)) {
    return {
      valid: false,
      errors: ['AI response must be a JSON object.'],
      data: null
    };
  }

  // Validate outer response.
  if (!validWorkflowStatuses.includes(data.status)) {
    errors.push('Invalid workflow status.');
  }

  const feedback = data.originalFeedback;

  if (!isObject(feedback)) {
    errors.push('Original feedback must be an object.');
  } else {
    const requiredFeedbackStrings = [
      'feedbackId',
      'source',
      'productArea',
      'title',
      'description',
      'severity',
      'createdAt'
    ];

    requiredFeedbackStrings.forEach(field => {
      if (typeof feedback[field] !== 'string') {
        errors.push(`Original feedback ${field} must be a string.`);
      }
    });

    if (!isStringArray(feedback.stepsToReproduce)) {
      errors.push('Steps to reproduce must be an array of strings.');
    }
  }

  const sources = data.sourcesConsulted;

  if (!isObject(sources)) {
    errors.push('Sources consulted must be an object.');
  } else {
    ['jira', 'confluence', 'bitbucket'].forEach(source => {
      if (!validSourceAvailability.includes(sources[source])) {
        errors.push(`Invalid ${source} source availability.`);
      }
    });
  }

  if (
    data.errorMessage !== undefined &&
    data.errorMessage !== null &&
    typeof data.errorMessage !== 'string'
  ) {
    errors.push('Error message must be a string or null.');
  }

  // Validate assessment.
  const assessment = data.assessment;

  if (!isObject(assessment)) {
    errors.push('Assessment must be an object.');
  } else {
    if (typeof assessment.issueKey !== 'string') {
      errors.push('Assessment issueKey must be a string.');
    }

    if (!validWorkflowStatuses.includes(assessment.status)) {
      errors.push('Invalid assessment workflow status.');
    }

    if (typeof assessment.generatedAt !== 'string') {
      errors.push('Assessment generatedAt must be a string.');
    }

    // Validate problem.
    const problem = assessment.problem;

    if (!isObject(problem)) {
      errors.push('Problem must be an object.');
    } else {
      if (typeof problem.summary !== 'string') {
        errors.push('Problem summary must be a string.');
      }

      if (typeof problem.category !== 'string') {
        errors.push('Problem category must be a string.');
      }

      if (typeof problem.severity !== 'string') {
        errors.push('Problem severity must be a string.');
      }

      if (!isStringArray(problem.unknowns)) {
        errors.push('Problem unknowns must be an array of strings.');
      }

      const feasibility = problem.feasibility;

      if (!isObject(feasibility)) {
        errors.push('Feasibility must be an object.');
      } else {
        if (!validFeasibilityStatuses.includes(feasibility.status)) {
          errors.push('Invalid feasibility status.');
        }

        if (typeof feasibility.reason !== 'string') {
          errors.push('Feasibility reason must be a string.');
        }

        if (!isStringArray(feasibility.assumptions)) {
          errors.push('Feasibility assumptions must be an array of strings.');
        }

        if (!isStringArray(feasibility.unknowns)) {
          errors.push('Feasibility unknowns must be an array of strings.');
        }
      }

      if (!Array.isArray(problem.affectedComponents) ||
        !problem.affectedComponents.every(component =>
          isObject(component) &&
          typeof component.name === 'string' &&
          validConfidenceLevels.includes(component.confidence) &&
          typeof component.evidence === 'string'
        )) {
        errors.push('Affected components have an invalid structure.');
      }
    }

    // Validate solutions.
    if (!Array.isArray(assessment.solutions)) {
      errors.push('Solutions must be an array.');
    } else {
      assessment.solutions.forEach((solution, index) => {
        if (!isObject(solution)) {
          errors.push(`Solution ${index + 1} must be an object.`);
          return;
        }

        ['id', 'description'].forEach(field => {
          if (typeof solution[field] !== 'string') {
            errors.push(`Solution ${index + 1}: ${field} must be a string.`);
          }
        });

        if (!isStringArray(solution.benefits) ||
          !isStringArray(solution.affectedFiles) ||
          !isStringArray(solution.dependencies) ||
          !isStringArray(solution.risks) ||
          !isStringArray(solution.tests)) {
          errors.push(`Solution ${index + 1} contains an invalid array.`);
        }

        if (!['low', 'medium', 'high'].includes(solution.effort)) {
          errors.push(`Solution ${index + 1} has invalid effort.`);
        }

        if (!validateEvidenceArray(solution.evidence)) {
          errors.push(`Solution ${index + 1} has invalid evidence.`);
        }
      });
    }

    // Validate historical matches.
    if (!Array.isArray(assessment.historicalMatches)) {
      errors.push('Historical matches must be an array.');
    } else {
      assessment.historicalMatches.forEach((match, index) => {
        if (!isObject(match)) {
          errors.push(`Historical match ${index + 1} must be an object.`);
          return;
        }

        ['issueKey', 'title', 'summary', 'recordedAt'].forEach(field => {
          if (typeof match[field] !== 'string') {
            errors.push(`Historical match ${index + 1}: ${field} must be a string.`);
          }
        });

        if (!validHistoricalOutcomes.includes(match.outcome)) {
          errors.push(`Historical match ${index + 1} has invalid outcome.`);
        }

        if (!validProvenanceTypes.includes(match.provenanceType)) {
          errors.push(`Historical match ${index + 1} has invalid provenance type.`);
        }

        if (
          match.prUrl !== undefined &&
          typeof match.prUrl !== 'string'
        ) {
          errors.push(`Historical match ${index + 1} has invalid PR URL.`);
        }
      });
    }

    // Validate recommendation.
    const recommendation = assessment.recommendation;

    if (!isObject(recommendation)) {
      errors.push('Recommendation must be an object.');
    } else {
      if (typeof recommendation.optionId !== 'string') {
        errors.push('Recommendation optionId must be a string.');
      }

      if (typeof recommendation.rationale !== 'string') {
        errors.push('Recommendation rationale must be a string.');
      }

      if (!validateEvidenceArray(recommendation.evidence)) {
        errors.push('Recommendation evidence has an invalid structure.');
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    data: errors.length === 0 ? data : null
  };
}

module.exports = { validateAnalysis };
