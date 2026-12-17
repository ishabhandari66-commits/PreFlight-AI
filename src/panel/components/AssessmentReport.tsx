import React from 'react';
import {
  Box,
  Heading,
  Lozenge,
  Stack,
  Text,
} from '@forge/react';
import type { AssessmentReportData, ConfidenceLevel } from '../types';

interface AssessmentReportProps {
  assessment: AssessmentReportData;
}

function getConfidenceAppearance(
  confidence: ConfidenceLevel
): 'success' | 'moved' | 'default' {
  switch (confidence) {
    case 'Confirmed':
      return 'success';
    case 'Likely':
      return 'moved';
    default:
      return 'default';
  }
}

export const AssessmentReport: React.FC<AssessmentReportProps> = ({ assessment }) => {
  const { problem, solutions, recommendation } = assessment;

  return (
    <Stack space="space.200">
      {/* 1. Problem Summary & Feasibility */}
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Problem Summary ({assessment.issueKey})</Heading>
          <Text>{problem.summary}</Text>
          <Text>
            Category: {problem.category} • Estimated Severity: {problem.severity}
          </Text>

          <Heading as="h4">Feasibility & Assumptions</Heading>
          <Lozenge appearance="moved">{problem.feasibility.status}</Lozenge>
          <Text>{problem.feasibility.reason}</Text>

          {problem.feasibility.assumptions.length > 0 && (
            <Stack space="space.050">
              <Text>Assumptions:</Text>
              {problem.feasibility.assumptions.map((item, idx) => (
                <Text key={`assumption-${idx}`}>• {item}</Text>
              ))}
            </Stack>
          )}
        </Stack>
      </Box>

      {/* 2. Affected Architecture / Components */}
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Affected Architecture & Components</Heading>
          {problem.affectedComponents.length > 0 ? (
            problem.affectedComponents.map((comp, idx) => (
              <Stack key={`comp-${idx}`} space="space.050">
                <Text>
                  {comp.name} —{' '}
                  <Lozenge appearance={getConfidenceAppearance(comp.confidence)}>
                    {comp.confidence}
                  </Lozenge>
                </Text>
                <Text>{comp.evidence}</Text>
              </Stack>
            ))
          ) : (
            <Text>No component impact verified yet.</Text>
          )}
        </Stack>
      </Box>

      {/* 3. Candidate Solutions */}
      <Box padding="space.150">
        <Stack space="space.150">
          <Heading as="h4">Candidate Solutions</Heading>
          {solutions.map((option) => (
            <Box key={option.id} padding="space.150">
              <Stack space="space.100">
                <Text>
                  {option.id.toUpperCase()} (Effort: {option.effort})
                </Text>
                <Text>{option.description}</Text>
                <Text>Benefits: {option.benefits.join('; ') || 'None listed'}</Text>
                <Text>
                  Likely Affected Files: {option.affectedFiles.join(', ') || 'None specified'}
                </Text>
                <Text>
                  Dependencies: {option.dependencies.join(', ') || 'None specified'}
                </Text>
                <Text>Risks & Side Effects: {option.risks.join('; ') || 'None listed'}</Text>
                <Text>Validation Tests: {option.tests.join('; ') || 'None listed'}</Text>

                {option.evidence.map((ev, i) => (
                  <Text key={`${option.id}-ev-${i}`}>
                    <Lozenge appearance={getConfidenceAppearance(ev.confidence)}>
                      {ev.confidence}
                    </Lozenge>{' '}
                    {ev.label}
                  </Text>
                ))}
              </Stack>
            </Box>
          ))}
        </Stack>
      </Box>

      {/* 4. Comparative Recommendation */}
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Comparative Recommendation</Heading>
          <Text>Recommended Option: {recommendation.optionId}</Text>
          <Text>{recommendation.rationale}</Text>
          {recommendation.evidence.map((ev, idx) => (
            <Text key={`rec-ev-${idx}`}>
              <Lozenge appearance={getConfidenceAppearance(ev.confidence)}>
                {ev.confidence}
              </Lozenge>{' '}
              {ev.label}
            </Text>
          ))}
        </Stack>
      </Box>

      {/* 5. Open Questions & Unknowns */}
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Open Questions & Unknowns</Heading>
          {problem.unknowns.length > 0 ? (
            problem.unknowns.map((q, idx) => (
              <Text key={`unknown-${idx}`}>• {q}</Text>
            ))
          ) : (
            <Text>No open questions recorded.</Text>
          )}
          <Text>Generated at: {assessment.generatedAt}</Text>
        </Stack>
      </Box>
    </Stack>
  );
};
