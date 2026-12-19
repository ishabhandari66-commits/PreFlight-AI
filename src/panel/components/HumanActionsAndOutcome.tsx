import React, { useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Select,
  Stack,
  Label,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import type { HistoricalMatch, SolutionOption } from '../types';

export interface HumanDecisionPayload {
  action: 'select_solution' | 'reject_solution' | 'request_investigation';
  optionId?: string;
  reason: string;
}

export interface OutcomeRecordPayload {
  outcome: HistoricalMatch['outcome'];
  prUrl?: string;
  summary: string;
}

interface HumanActionsAndOutcomeProps {
  solutions: SolutionOption[];
  recommendedOptionId?: string;
  onDecisionSubmit?: (payload: HumanDecisionPayload) => Promise<void> | void;
  onOutcomeSubmit?: (payload: OutcomeRecordPayload) => Promise<void> | void;
}

export const HumanActionsAndOutcome: React.FC<HumanActionsAndOutcomeProps> = ({
  solutions,
  recommendedOptionId,
  onDecisionSubmit,
  onOutcomeSubmit,
}) => {
  const defaultOptionId = recommendedOptionId || solutions[0]?.id || 'option-1';

  const [selectedOptionId, setSelectedOptionId] = useState<string>(defaultOptionId);
  const [reason, setReason] = useState<string>('');
  const [decisionStatus, setDecisionStatus] = useState<string>('');

  const [outcome, setOutcome] = useState<HistoricalMatch['outcome']>('Successful');
  const [prUrl, setPrUrl] = useState<string>('');
  const [outcomeSummary, setOutcomeSummary] = useState<string>('');
  const [outcomeStatus, setOutcomeStatus] = useState<string>('');

  const handleDecision = async (
    action: HumanDecisionPayload['action']
  ) => {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setDecisionStatus('Please enter a brief reason or note before submitting.');
      return;
    }

    const payload: HumanDecisionPayload = {
      action,
      optionId: action === 'request_investigation' ? undefined : selectedOptionId,
      reason: trimmedReason,
    };

    if (onDecisionSubmit) {
      await onDecisionSubmit(payload);
    }

    setDecisionStatus(
      `Recorded ${action.replace('_', ' ')} (${payload.optionId ?? 'no option'}): "${trimmedReason}"`
    );
    setReason('');
  };

  const handleOutcomeSave = async () => {
    const trimmedSummary = outcomeSummary.trim();
    if (!trimmedSummary) {
      setOutcomeStatus('Please enter a summary of the result, tests, or side effects.');
      return;
    }

    const payload: OutcomeRecordPayload = {
      outcome,
      prUrl: prUrl.trim() || undefined,
      summary: trimmedSummary,
    };

    if (onOutcomeSubmit) {
      await onOutcomeSubmit(payload);
    }

    setOutcomeStatus(`Saved outcome "${outcome}" for future historical lookups.`);
    setPrUrl('');
    setOutcomeSummary('');
  };

  const optionItems =
    solutions.length > 0
      ? solutions.map((s) => ({
          label: `${s.id.toUpperCase()} — ${s.description.slice(0, 60)}`,
          value: s.id,
        }))
      : [{ label: 'option-1', value: 'option-1' }];

  const outcomeItems: Array<{ label: string; value: HistoricalMatch['outcome'] }> = [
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
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Developer Review & Decision</Heading>
          <Text>
            Select a candidate solution, reject an option, or request further investigation. No
            code changes happen automatically.
          </Text>

          <Label labelFor="target-solution-option">Target solution option</Label>

          <Select
            options={optionItems}
            onChange={(val: unknown) => {
              if (typeof val === 'string') {
                setSelectedOptionId(val);
              } else if (val && typeof val === 'object' && 'value' in val) {
                setSelectedOptionId(String((val as { value: string }).value));
              }
            }}
          />

          <Label labelFor="rationale-notes">Rationale / review notes</Label>

          <TextArea
            placeholder="Explain why you selected/rejected this option or what needs investigation..."
            value={reason}
            onChange={(e: unknown) => {
              if (typeof e === 'string') setReason(e);
              else if (e && typeof e === 'object' && 'target' in e) {
                const target = (e as { target?: { value?: string } }).target;
                if (typeof target?.value === 'string') setReason(target.value);
              }
            }}
          />

          <Inline space="space.100">
            <Button
              appearance="primary"
              onClick={() => handleDecision('select_solution')}
            >
              Select Solution
            </Button>
            <Button
              appearance="warning"
              onClick={() => handleDecision('reject_solution')}
            >
              Reject Option
            </Button>
            <Button
              appearance="subtle"
              onClick={() => handleDecision('request_investigation')}
            >
              Request Investigation
            </Button>
          </Inline>

          {decisionStatus && <Text>{decisionStatus}</Text>}
        </Stack>
      </Box>

      {/* 2. Post-Implementation Outcome Recording */}
      <Box padding="space.150">
        <Stack space="space.100">
          <Heading as="h4">Record Implementation Outcome</Heading>
          <Text>
            After testing or rollout, log what happened so future investigations learn from this
            issue.
          </Text>

          <Label labelFor="outcome-status">Outcome status</Label>

          <Select
            options={outcomeItems}
            onChange={(val: unknown) => {
              if (typeof val === 'string') {
                setOutcome(val as HistoricalMatch['outcome']);
              } else if (val && typeof val === 'object' && 'value' in val) {
                setOutcome(
                  String((val as { value: string }).value) as HistoricalMatch['outcome']
                );
              }
            }}
          />

          <Label labelFor="related-pr-url">Related PR or commit URL (optional)</Label>

          <Textfield
            placeholder="https://bitbucket.org/workspace/repo/pull-requests/12"
            value={prUrl}
            onChange={(e: unknown) => {
              if (typeof e === 'string') setPrUrl(e);
              else if (e && typeof e === 'object' && 'target' in e) {
                const target = (e as { target?: { value?: string } }).target;
                if (typeof target?.value === 'string') setPrUrl(target.value);
              }
            }}
          />

          <Label labelFor="outcome-summary">Outcome summary, tests run, or side effects</Label>

          <TextArea
            placeholder="Describe what worked, any regressions/side effects, or follow-up items..."
            value={outcomeSummary}
            onChange={(e: unknown) => {
              if (typeof e === 'string') setOutcomeSummary(e);
              else if (e && typeof e === 'object' && 'target' in e) {
                const target = (e as { target?: { value?: string } }).target;
                if (typeof target?.value === 'string') setOutcomeSummary(target.value);
              }
            }}
          />

          <Button appearance="primary" onClick={handleOutcomeSave}>
            Save Outcome to History
          </Button>

          {outcomeStatus && <Text>{outcomeStatus}</Text>}
        </Stack>
      </Box>
    </Stack>
  );
};


