import React from 'react';
import {
  Box,
  Heading,
  Inline,
  Lozenge,
  Stack,
  Text,
} from '@forge/react';
import type { PanelViewModel, PanelWorkflowStatus, SourceAvailability } from '../types';

interface StatusHeaderProps {
  status: PanelWorkflowStatus;
  originalFeedback: PanelViewModel['originalFeedback'];
  sourcesConsulted: PanelViewModel['sourcesConsulted'];
}

function getStatusAppearance(
  status: PanelWorkflowStatus
): 'success' | 'inprogress' | 'moved' | 'removed' | 'default' {
  switch (status) {
    case 'assessment_ready':
    case 'solution_selected':
    case 'outcome_recorded':
      return 'success';
    case 'analysis_pending':
    case 'analysing':
    case 'in_progress':
      return 'inprogress';
    case 'human_review':
    case 'investigation_required':
      return 'moved';
    case 'analysis_failed':
      return 'removed';
    default:
      return 'default';
  }
}

function formatStatusLabel(status: PanelWorkflowStatus): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getSourceAppearance(
  availability: SourceAvailability
): 'success' | 'inprogress' | 'removed' {
  if (availability === 'available') return 'success';
  if (availability === 'checking') return 'inprogress';
  return 'removed';
}

export const StatusHeader: React.FC<StatusHeaderProps> = ({
  status,
  originalFeedback,
  sourcesConsulted,
}) => {
  return (
    <Box padding="space.150">
      <Stack space="space.150">
        {/* Title & Status */}
        <Inline spread="space-between" alignBlock="center">
          <Heading as="h3">PreFlight AI Assessment</Heading>
          <Lozenge appearance={getStatusAppearance(status)}>
            {formatStatusLabel(status)}
          </Lozenge>
        </Inline>

        {/* Context Sources Consulted */}
        <Inline space="space.100" alignBlock="center">
          <Text>Sources:</Text>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.jira)}>
            Jira: {sourcesConsulted.jira}
          </Lozenge>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.confluence)}>
            Confluence: {sourcesConsulted.confluence}
          </Lozenge>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.bitbucket)}>
            Bitbucket: {sourcesConsulted.bitbucket}
          </Lozenge>
        </Inline>

        {/* Preserved Original Customer Feedback */}
        <Box padding="space.100">
          <Stack space="space.050">
            <Text>
              Original Customer Feedback ({originalFeedback.feedbackId} •{' '}
              {originalFeedback.productArea}): {originalFeedback.title}
            </Text>
            <Text>{originalFeedback.description}</Text>
            {originalFeedback.stepsToReproduce.length > 0 && (
              <Stack space="space.050">
                <Text>Steps to reproduce:</Text>
                {originalFeedback.stepsToReproduce.map((step, idx) => (
                  <Text key={`step-${idx}`}>
                    {idx + 1}. {step}
                  </Text>
                ))}
              </Stack>
            )}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
};
