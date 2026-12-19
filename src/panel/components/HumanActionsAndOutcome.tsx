import React, { useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Strong,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import type {
  HistoricalIssueRecord,
  HistoricalOutcomeStatus,
  HumanDecisionPayload,
  HumanDecisionRecord,
  OutcomeRecordPayload,
  SolutionOption,
} from '../types';

export type { HumanDecisionPayload, OutcomeRecordPayload };

interface HumanActionsAndOutcomeProps {
  solutions: SolutionOption[];
  recommendedOptionId?: string;
  decisions?: HumanDecisionRecord[];
  recordedOutcome?: HistoricalIssueRecord;
  onDecisionSubmit?: (payload: HumanDecisionPayload) => Promise<void> | void;
  onOutcomeSubmit?: (payload: OutcomeRecordPayload) => Promise<void> | void;
}

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'border.radius',
  padding: 'space.200',
});

function extractTextValue(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'target' in e) {
    const val = (e as { target?: { value?: string } }).target?.value;
    if (typeof val === 'string') return val;
  }
  return '';
}

function splitListInput(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const HumanActionsAndOutcome: React.FC<HumanActionsAndOutcomeProps> = ({
  solutions,
  recommendedOptionId,
  decisions = [],
  recordedOutcome,
  onDecisionSubmit,
  onOutcomeSubmit,
}) => {
  const defaultOptionId = recommendedOptionId || solutions[0]?.id || 'option-1';

  const [selectedOptionId, setSelectedOptionId] = useState<string>(defaultOptionId);
  const [reason, setReason] = useState<string>('');
  const [createSubtasks, setCreateSubtasks] = useState<boolean>(false);
  const [decisionStatus, setDecisionStatus] = useState<string>('');
  const [submittingDecision, setSubmittingDecision] = useState<boolean>(false);

  const [outcome, setOutcome] = useState<HistoricalOutcomeStatus>('Successful');
  const [selectedApproach, setSelectedApproach] = useState<string>('');
  const [changedFilesInput, setChangedFilesInput] = useState<string>('');
  const [prUrl, setPrUrl] = useState<string>('');
  const [testsInput, setTestsInput] = useState<string>('');
  const [testResults, setTestResults] = useState<string>('');
  const [regressionsInput, setRegressionsInput] = useState<string>('');
  const [outcomeSummary, setOutcomeSummary] = useState<string>('');
  const [outcomeStatus, setOutcomeStatus] = useState<string>('');
  const [submittingOutcome, setSubmittingOutcome] = useState<boolean>(false);

  const handleDecision = async (action: HumanDecisionPayload['action']) => {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setDecisionStatus('Please enter a brief rationale (at least 3 characters) before submitting.');
      return;
    }

    setSubmittingDecision(true);
    try {
      const payload: HumanDecisionPayload = {
        action,
        optionId: action === 'request_investigation' ? undefined : selectedOptionId,
        reason: trimmedReason,
        createSubtasks: action === 'select_solution' ? createSubtasks : false,
      };

      if (onDecisionSubmit) {
        await onDecisionSubmit(payload);
      }

      setDecisionStatus(
        `Recorded "${action.replace(/_/g, ' ')}" (${payload.optionId ?? 'investigation'}).`
      );
      setReason('');
      setCreateSubtasks(false);
    } catch (err) {
      setDecisionStatus(
        `Failed to record decision: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleOutcomeSave = async () => {
    const trimmedSummary = outcomeSummary.trim();
    if (trimmedSummary.length < 5) {
      setOutcomeStatus('Please enter an outcome summary (at least 5 characters).');
      return;
    }

    setSubmittingOutcome(true);
    try {
      const payload: OutcomeRecordPayload = {
        outcome,
        selectedApproach: selectedApproach.trim() || undefined,
        changedFiles: splitListInput(changedFilesInput),
        prUrl: prUrl.trim() || undefined,
        testsExecuted: splitListInput(testsInput),
        testResults: testResults.trim() || undefined,
        regressions: splitListInput(regressionsInput),
        summary: trimmedSummary,
      };

      if (onOutcomeSubmit) {
        await onOutcomeSubmit(payload);
      }

      setOutcomeStatus(
        `Saved human-confirmed outcome "${outcome}" to the Historical Solution Repository.`
      );
      setSelectedApproach('');
      setChangedFilesInput('');
      setPrUrl('');
      setTestsInput('');
      setTestResults('');
      setRegressionsInput('');
      setOutcomeSummary('');
    } catch (err) {
      setOutcomeStatus(
        `Failed to save outcome: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setSubmittingOutcome(false);
    }
  };

  const optionItems =
    solutions.length > 0
      ? solutions.map((s) => ({
          label: `${s.id.toUpperCase()} — ${(s.title || s.description).slice(0, 60)}`,
          value: s.id,
        }))
      : [{ label: 'option-1', value: 'option-1' }];

  const outcomeItems: Array<{ label: string; value: HistoricalOutcomeStatus }> = [
    { label: 'Successful', value: 'Successful' },
    { label: 'Partially successful', value: 'Partially successful' },
    { label: 'Failed', value: 'Failed' },
    { label: 'Reverted', value: 'Reverted' },
    { label: 'Not attempted', value: 'Not attempted' },
    { label: 'Unknown', value: 'Unknown' },
  ];

  return (
    <Stack space="space.200">
      {/* 1. Human Solution Selection / Investigation */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h4">Human Engineering Review & Decision</Heading>
          <Text>
            PreFlight AI is strictly decision-support. A developer remains responsible for
            selecting, rejecting, or investigating options — no code changes or PRs are created
            automatically.
          </Text>

          {decisions.length > 0 && (
            <SectionMessage
              appearance="information"
              title={`Recorded Decisions (${decisions.length})`}
            >
              <Stack space="space.050">
                {decisions.map((d, idx) => (
                  <Text key={`dec-${idx}`}>
                    • <Strong>{d.action.replace(/_/g, ' ').toUpperCase()}</Strong>
                    {d.optionId ? ` (${d.optionId})` : ''}: {d.reason} — {d.decidedAt}
                    {d.createdSubtaskKeys?.length
                      ? ` [Subtasks: ${d.createdSubtaskKeys.join(', ')}]`
                      : ''}
                  </Text>
                ))}
              </Stack>
            </SectionMessage>
          )}

          <Label labelFor="target-solution-option">Target solution option</Label>
          <Select
            options={optionItems}
            onChange={(val: unknown) => {
              if (typeof val === 'string') setSelectedOptionId(val);
              else if (val && typeof val === 'object' && 'value' in val) {
                setSelectedOptionId(String((val as { value: string }).value));
              }
            }}
          />

          <Label labelFor="rationale-notes">Decision rationale / review notes *</Label>
          <TextArea
            placeholder="Explain why you selected or rejected this option, or what must be investigated..."
            value={reason}
            onChange={(e: unknown) => setReason(extractTextValue(e))}
          />

          <Checkbox
            label="Create Jira implementation & validation subtasks when selecting a solution"
            isChecked={createSubtasks}
            onChange={(e: unknown) => {
              const checked = Boolean(
                (e as { target?: { checked?: boolean } })?.target?.checked
              );
              setCreateSubtasks(checked);
            }}
          />

          <Inline space="space.100">
            <Button
              appearance="primary"
              isDisabled={submittingDecision}
              onClick={() => handleDecision('select_solution')}
            >
              Select Solution
            </Button>
            <Button
              appearance="warning"
              isDisabled={submittingDecision}
              onClick={() => handleDecision('reject_solution')}
            >
              Reject Option
            </Button>
            <Button
              appearance="subtle"
              isDisabled={submittingDecision}
              onClick={() => handleDecision('request_investigation')}
            >
              Request Investigation
            </Button>
          </Inline>

          {decisionStatus && <Text>{decisionStatus}</Text>}
        </Stack>
      </Box>

      {/* 2. Post-Implementation Outcome Recording */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h4">Record Implementation Outcome (Step 9)</Heading>
          <Text>
            After implementation and testing, log the actual result, changed files, PR, tests,
            and side effects to update the persistent Historical Solution Repository.
          </Text>

          {recordedOutcome && (
            <SectionMessage
              appearance="success"
              title={`Latest Recorded Outcome: ${recordedOutcome.outcome.status}`}
            >
              <Stack space="space.050">
                <Text>{recordedOutcome.outcome.summary}</Text>
                <Inline space="space.075">
                  <Lozenge appearance="success">Human-confirmed</Lozenge>
                  <Text>Recorded at: {recordedOutcome.outcome.recordedAt}</Text>
                </Inline>
              </Stack>
            </SectionMessage>
          )}

          <Label labelFor="outcome-status">Final outcome status *</Label>
          <Select
            options={outcomeItems}
            onChange={(val: unknown) => {
              if (typeof val === 'string') {
                setOutcome(val as HistoricalOutcomeStatus);
              } else if (val && typeof val === 'object' && 'value' in val) {
                setOutcome(
                  String((val as { value: string }).value) as HistoricalOutcomeStatus
                );
              }
            }}
          />

          <Label labelFor="selected-approach">Selected approach implemented</Label>
          <Textfield
            placeholder="e.g., Enforced Idempotency-Key validation and pending order state"
            value={selectedApproach}
            onChange={(e: unknown) => setSelectedApproach(extractTextValue(e))}
          />

          <Label labelFor="changed-files">Changed files (comma or newline separated)</Label>
          <Textfield
            placeholder="src/services/checkoutService.ts, src/controllers/orderController.ts"
            value={changedFilesInput}
            onChange={(e: unknown) => setChangedFilesInput(extractTextValue(e))}
          />

          <Label labelFor="related-pr-url">Related PR or commit URL (optional)</Label>
          <Textfield
            placeholder="https://bitbucket.org/workspace/repo/pull-requests/104"
            value={prUrl}
            onChange={(e: unknown) => setPrUrl(extractTextValue(e))}
          />

          <Label labelFor="tests-executed">Tests executed (comma or newline separated)</Label>
          <Textfield
            placeholder="Duplicate checkout unit test, Staging slow-network E2E test"
            value={testsInput}
            onChange={(e: unknown) => setTestsInput(extractTextValue(e))}
          />

          <Label labelFor="test-results">Test results</Label>
          <Textfield
            placeholder="All 14 integration tests passed in staging"
            value={testResults}
            onChange={(e: unknown) => setTestResults(extractTextValue(e))}
          />

          <Label labelFor="regressions">Regressions or side effects (optional, comma separated)</Label>
          <Textfield
            placeholder="None observed"
            value={regressionsInput}
            onChange={(e: unknown) => setRegressionsInput(extractTextValue(e))}
          />

          <Label labelFor="outcome-summary">Final outcome summary & notes *</Label>
          <TextArea
            placeholder="Summarize what changed, validation results, and any regressions or lessons learned..."
            value={outcomeSummary}
            onChange={(e: unknown) => setOutcomeSummary(extractTextValue(e))}
          />

          <Button
            appearance="primary"
            isDisabled={submittingOutcome}
            onClick={handleOutcomeSave}
          >
            {submittingOutcome ? 'Saving...' : 'Save Outcome to Historical Repository'}
          </Button>

          {outcomeStatus && <Text>{outcomeStatus}</Text>}
        </Stack>
      </Box>
    </Stack>
  );
};
