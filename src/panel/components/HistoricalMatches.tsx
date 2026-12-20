import React, { useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  Select,
  Stack,
  Strong,
  Text,
  TextArea,
  xcss,
} from '@forge/react';
import type {
  HistoricalCorrectionPayload,
  HistoricalMatch,
  HistoricalOutcomeStatus,
} from '../types';

interface HistoricalMatchesProps {
  matches: HistoricalMatch[];
  onCorrectOutcome?: (payload: HistoricalCorrectionPayload) => Promise<void> | void;
}

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

const itemCardStyle = xcss({
  backgroundColor: 'color.background.neutral',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

function getOutcomeAppearance(
  outcome: HistoricalOutcomeStatus
): 'success' | 'moved' | 'removed' | 'default' {
  switch (outcome) {
    case 'Successful':
      return 'success';
    case 'Partially successful':
      return 'moved';
    case 'Failed':
    case 'Reverted':
      return 'removed';
    default:
      return 'default';
  }
}

const OUTCOME_OPTIONS: Array<{ label: string; value: HistoricalOutcomeStatus }> = [
  { label: 'Successful', value: 'Successful' },
  { label: 'Partially successful', value: 'Partially successful' },
  { label: 'Failed', value: 'Failed' },
  { label: 'Reverted', value: 'Reverted' },
  { label: 'Not attempted', value: 'Not attempted' },
  { label: 'Unknown', value: 'Unknown' },
];

export const HistoricalMatches: React.FC<HistoricalMatchesProps> = ({
  matches,
  onCorrectOutcome,
}) => {
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [correctedOutcome, setCorrectedOutcome] =
    useState<HistoricalOutcomeStatus>('Partially successful');
  const [correctionNote, setCorrectionNote] = useState<string>('');
  const [markUnverified, setMarkUnverified] = useState<boolean>(false);
  const [correctionFeedback, setCorrectionFeedback] = useState<string>('');

  const handleSaveCorrection = async (recordId: string) => {
    if (!correctionNote.trim()) {
      setCorrectionFeedback('Please enter a brief explanation for this correction.');
      return;
    }
    if (onCorrectOutcome) {
      await onCorrectOutcome({
        recordId,
        outcome: correctedOutcome,
        markUnverified,
        note: correctionNote.trim(),
      });
    }
    setCorrectionFeedback(`Updated historical record ${recordId} to "${correctedOutcome}".`);
    setEditingRecordId(null);
    setCorrectionNote('');
  };

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Heading as="h4">I. Historical Matches & Prior Outcomes</Heading>
        <Text>
          Previous investigations ranked by symptom/component similarity. Human-confirmed
          outcomes are prioritized over AI-inferred summaries.
        </Text>

        {correctionFeedback && <Text>{correctionFeedback}</Text>}

        {matches.length === 0 ? (
          <Text>
            No similar prior investigations or recorded outcomes found yet. Recording outcomes on
            resolved issues builds this repository automatically.
          </Text>
        ) : (
          matches.map((match) => (
            <Box key={match.issueKey} xcss={itemCardStyle}>
              <Stack space="space.075">
                <Inline spread="space-between" alignBlock="center">
                  <Inline space="space.075" alignBlock="center">
                    {match.issueUrl ? (
                      <Text>
                        <Link href={match.issueUrl}>
                          {match.issueKey}: {match.title}
                        </Link>
                      </Text>
                    ) : (
                      <Text>
                        <Strong>
                          {match.issueKey}: {match.title}
                        </Strong>
                      </Text>
                    )}
                  </Inline>
                  <Lozenge appearance={getOutcomeAppearance(match.outcome)}>
                    {match.outcome}
                  </Lozenge>
                </Inline>

                {match.matchReason && (
                  <Text>
                    <Strong>Why it matched:</Strong> {match.matchReason}
                    {typeof match.similarityScore === 'number'
                      ? ` (Score: ${Math.round(match.similarityScore * 100)}%)`
                      : ''}
                  </Text>
                )}

                {match.attemptedApproach && (
                  <Text>
                    <Strong>Attempted approach:</Strong> {match.attemptedApproach}
                  </Text>
                )}

                <Text>{match.summary}</Text>

                {match.changedFiles && match.changedFiles.length > 0 && (
                  <Text>
                    <Strong>Changed files:</Strong> {match.changedFiles.join(', ')}
                  </Text>
                )}

                {match.sideEffects && match.sideEffects.length > 0 && (
                  <Text>
                    <Strong>Known side effects / regressions:</Strong>{' '}
                    {match.sideEffects.join('; ')}
                  </Text>
                )}

                {match.validationResults && (
                  <Text>
                    <Strong>Validation results:</Strong> {match.validationResults}
                  </Text>
                )}

                <Inline spread="space-between" alignBlock="center">
                  <Inline space="space.100" alignBlock="center">
                    <Lozenge
                      appearance={
                        match.provenanceType === 'human-confirmed'
                          ? 'success'
                          : 'default'
                      }
                    >
                      {match.provenanceType === 'human-confirmed'
                        ? 'Human-confirmed'
                        : 'AI-inferred'}
                    </Lozenge>
                    <Text>Recorded: {match.recordedAt}</Text>
                    {match.prUrl && (
                      <Text>
                        <Link href={match.prUrl}>View PR / Commit</Link>
                      </Text>
                    )}
                  </Inline>

                  {match.recordId && onCorrectOutcome && (
                    <Button
                      appearance="subtle"
                      onClick={() => {
                        setEditingRecordId(
                          editingRecordId === match.recordId ? null : match.recordId!
                        );
                        setCorrectedOutcome(match.outcome);
                      }}
                    >
                      {editingRecordId === match.recordId ? 'Cancel' : 'Correct Outcome'}
                    </Button>
                  )}
                </Inline>

                {match.recordId && editingRecordId === match.recordId && (
                  <Stack space="space.075">
                    <Label labelFor={`corr-outcome-${match.recordId}`}>
                      Corrected outcome status
                    </Label>
                    <Select
                      options={OUTCOME_OPTIONS}
                      onChange={(val: unknown) => {
                        if (typeof val === 'string') {
                          setCorrectedOutcome(val as HistoricalOutcomeStatus);
                        } else if (val && typeof val === 'object' && 'value' in val) {
                          setCorrectedOutcome(
                            String((val as { value: string }).value) as HistoricalOutcomeStatus
                          );
                        }
                      }}
                    />
                    <Checkbox
                      label="Mark record as unverified (AI-inferred)"
                      isChecked={markUnverified}
                      onChange={(e: unknown) => {
                        const checked = Boolean(
                          (e as { target?: { checked?: boolean } })?.target?.checked
                        );
                        setMarkUnverified(checked);
                      }}
                    />
                    <TextArea
                      placeholder="Why is this historical outcome being corrected?"
                      value={correctionNote}
                      onChange={(e: unknown) => {
                        if (typeof e === 'string') setCorrectionNote(e);
                        else if (e && typeof e === 'object' && 'target' in e) {
                          const v = (e as { target?: { value?: string } }).target?.value;
                          if (typeof v === 'string') setCorrectionNote(v);
                        }
                      }}
                    />
                    <Button
                      appearance="primary"
                      onClick={() => handleSaveCorrection(match.recordId!)}
                    >
                      Save Correction
                    </Button>
                  </Stack>
                )}
              </Stack>
            </Box>
          ))
        )}
      </Stack>
    </Box>
  );
};
