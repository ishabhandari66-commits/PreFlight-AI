import {
  AssessmentReportDataSchema,
  CustomerFeedbackPayloadSchema,
  FeedbackIntakeRequestSchema,
  HistoricalIssueRecordSchema,
  HumanDecisionPayloadSchema,
  OutcomeRecordPayloadSchema,
  RetrievedContextSchema,
} from '../src/shared/types';
import {
  SAMPLE_ASSESSMENT,
  SAMPLE_FEEDBACK,
  SAMPLE_HISTORICAL_RECORDS,
  SAMPLE_RETRIEVED_CONTEXT,
} from '../src/shared/fixtures';
import { redactSensitiveText, sanitizeForPrompt } from '../src/shared/privacy';

describe('Phase 0 — Canonical Shared Contract & Privacy Utilities', () => {
  test('validates canonical CustomerFeedbackPayload fixture', () => {
    const parsed = CustomerFeedbackPayloadSchema.parse(SAMPLE_FEEDBACK);
    expect(parsed.feedbackId).toBe('fb-2026-104');
    expect(parsed.productArea).toBe('checkout');
  });

  test('rejects invalid feedback payloads (too short title/description)', () => {
    const result = FeedbackIntakeRequestSchema.safeParse({
      productArea: 'checkout',
      title: 'Hi',
      description: 'short',
    });
    expect(result.success).toBe(false);
  });

  test('validates canonical RetrievedContext fixture', () => {
    const parsed = RetrievedContextSchema.parse(SAMPLE_RETRIEVED_CONTEXT);
    expect(parsed.issueKey).toBe('PAY-104');
    expect(parsed.bitbucket.files).toHaveLength(2);
  });

  test('validates canonical 10-section AssessmentReportData fixture', () => {
    const parsed = AssessmentReportDataSchema.parse(SAMPLE_ASSESSMENT);
    expect(parsed.solutions.length).toBeGreaterThanOrEqual(2);
    expect(parsed.recommendation.optionId).toBe('option-1');
    expect(parsed.feasibility.status).toBe('solvable');
  });

  test('validates HistoricalIssueRecord schema', () => {
    const parsed = HistoricalIssueRecordSchema.parse(SAMPLE_HISTORICAL_RECORDS[0]);
    expect(parsed.provenance.provenanceType).toBe('human-confirmed');
    expect(parsed.outcome.status).toBe('Partially successful');
  });

  test('validates HumanDecisionPayload and OutcomeRecordPayload schemas', () => {
    const decision = HumanDecisionPayloadSchema.parse({
      action: 'select_solution',
      optionId: 'option-1',
      reason: 'Aligns with ADR-014 and mitigates PAY-81 regressions',
      createSubtasks: true,
    });
    expect(decision.action).toBe('select_solution');

    const outcome = OutcomeRecordPayloadSchema.parse({
      outcome: 'Successful',
      prUrl: 'https://bitbucket.org/example/commerce/pull-requests/104',
      changedFiles: ['src/services/checkoutService.ts'],
      testsExecuted: ['npm test'],
      summary: 'Idempotency key enforcement eliminated duplicate charges in staging.',
    });
    expect(outcome.outcome).toBe('Successful');
  });

  test('redacts emails, bearer tokens, API keys, and secrets before prompts/logs', () => {
    const raw =
      'Customer alice@example.com failed with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def and api_key=sk-1234567890abcdef1234567890';
    const redacted = redactSensitiveText(raw);
    expect(redacted).not.toContain('alice@example.com');
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('sk-1234567890abcdef');
    expect(redacted).toContain('[REDACTED_EMAIL]');
    expect(sanitizeForPrompt('x'.repeat(500), 50).length).toBeLessThanOrEqual(50);
  });
});
