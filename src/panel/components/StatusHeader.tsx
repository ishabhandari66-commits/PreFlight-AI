import React, { useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import type {
  PanelViewModel,
  PanelWorkflowStatus,
  SourceAvailability,
} from '../types';

interface StatusHeaderProps {
  issueKey?: string;
  status: PanelWorkflowStatus;
  originalFeedback: PanelViewModel['originalFeedback'];
  sourcesConsulted: PanelViewModel['sourcesConsulted'];
  sourceDetails?: PanelViewModel['sourceDetails'];
  updatedAt?: string;
  onRefresh?: () => void;
  onRetry?: () => void;
  retrying?: boolean;
}

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

const feedbackBoxStyle = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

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
  issueKey,
  status,
  originalFeedback,
  sourcesConsulted,
  sourceDetails,
  updatedAt,
  onRefresh,
  onRetry,
  retrying,
}) => {
  const [showFeedbackDetails, setShowFeedbackDetails] = useState<boolean>(false);

  const unavailableReasons: string[] = [];
  if (sourcesConsulted.jira === 'unavailable') {
    unavailableReasons.push(
      `Jira: ${sourceDetails?.jira?.reason ?? 'Unavailable during retrieval.'}`
    );
  }
  if (sourcesConsulted.confluence === 'unavailable') {
    unavailableReasons.push(
      `Confluence: ${sourceDetails?.confluence?.reason ?? 'Unavailable or not connected.'}`
    );
  }
  if (sourcesConsulted.bitbucket === 'unavailable') {
    unavailableReasons.push(
      `Bitbucket: ${sourceDetails?.bitbucket?.reason ?? 'Repository access unavailable.'}`
    );
  }

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        {/* Title, Status & Actions */}
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Heading as="h3">
              PreFlight AI {issueKey ? `• ${issueKey}` : ''}
            </Heading>
            <Lozenge appearance={getStatusAppearance(status)}>
              {formatStatusLabel(status)}
            </Lozenge>
          </Inline>
          <Inline space="space.075" shouldWrap>
            <Button
              appearance="subtle"
              onClick={() => setShowFeedbackDetails((v) => !v)}
            >
              {showFeedbackDetails ? 'Hide Feedback' : 'Original Feedback'}
            </Button>
            {onRefresh && (
              <Button appearance="subtle" onClick={onRefresh}>
                Refresh
              </Button>
            )}
            {onRetry && (
              <Button
                appearance="default"
                isDisabled={Boolean(retrying)}
                onClick={onRetry}
              >
                {retrying ? 'Re-running...' : 'Re-run'}
              </Button>
            )}
          </Inline>
        </Inline>

        {/* Context Sources Consulted */}
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text>
            <Strong>Sources:</Strong>
          </Text>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.jira)}>
            Jira: {sourcesConsulted.jira}
            {sourceDetails?.jira ? ` (${sourceDetails.jira.itemCount})` : ''}
          </Lozenge>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.confluence)}>
            Confluence: {sourcesConsulted.confluence}
            {sourceDetails?.confluence
              ? ` (${sourceDetails.confluence.itemCount})`
              : ''}
          </Lozenge>
          <Lozenge appearance={getSourceAppearance(sourcesConsulted.bitbucket)}>
            Bitbucket: {sourcesConsulted.bitbucket}
            {sourceDetails?.bitbucket
              ? ` (${sourceDetails.bitbucket.itemCount})`
              : ''}
          </Lozenge>
        </Inline>

        {/* Compact Preserved Feedback Summary (expandable for full verbatim text) */}
        <Text>
          <Strong>Feedback ({originalFeedback.feedbackId}):</Strong>{' '}
          {originalFeedback.title} ({originalFeedback.productArea} •{' '}
          {originalFeedback.severity})
        </Text>

        {showFeedbackDetails && (
          <Stack space="space.100">
            {unavailableReasons.length > 0 && (
              <SectionMessage
                appearance="warning"
                title="Incomplete Source Coverage"
              >
                <Stack space="space.050">
                  {unavailableReasons.map((reason, idx) => (
                    <Text key={`unavail-${idx}`}>• {reason}</Text>
                  ))}
                </Stack>
              </SectionMessage>
            )}

            <Box xcss={feedbackBoxStyle}>
              <Stack space="space.075">
                <Inline space="space.075" shouldWrap>
                  <Text>
                    <Strong>Original Customer Feedback (Preserved Verbatim)</Strong>
                  </Text>
                  <Lozenge appearance="default">{originalFeedback.source}</Lozenge>
                  <Lozenge appearance="inprogress">
                    Area: {originalFeedback.productArea}
                  </Lozenge>
                  <Lozenge appearance="moved">
                    Reported: {originalFeedback.severity}
                  </Lozenge>
                </Inline>

                <Text>{originalFeedback.description}</Text>

                {originalFeedback.stepsToReproduce.length > 0 && (
                  <Stack space="space.050">
                    <Text>
                      <Strong>Steps to reproduce:</Strong>
                    </Text>
                    {originalFeedback.stepsToReproduce.map((step, idx) => (
                      <Text key={`step-${idx}`}>
                        {idx + 1}. {step}
                      </Text>
                    ))}
                  </Stack>
                )}

                {originalFeedback.additionalContext && (
                  <Text>
                    <Strong>Additional context:</Strong>{' '}
                    {originalFeedback.additionalContext}
                  </Text>
                )}

                {updatedAt && <Text>Last updated: {updatedAt}</Text>}
              </Stack>
            </Box>
          </Stack>
        )}
      </Stack>
    </Box>
  );
};
