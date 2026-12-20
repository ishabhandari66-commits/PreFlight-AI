import { analyseFeedback } from '../src/analysis/engine';
import { buildAnalysisPrompts } from '../src/analysis/promptBuilder';
import type { LLMProvider } from '../src/analysis/llmProvider';
import {
  SAMPLE_ASSESSMENT,
  SAMPLE_RETRIEVED_CONTEXT,
} from '../src/shared/fixtures';
import type { RetrievedContext } from '../src/shared/types';

describe('Phase 3 — AI Analysis Engine, Grounding & Anti-Hallucination', () => {
  test('produces complete 10-section grounded report when Bitbucket is available', async () => {
    const report = await analyseFeedback(SAMPLE_RETRIEVED_CONTEXT, { llmProvider: null });
    expect(report.status).toBe('assessment_ready');
    expect(report.feasibility.status).toBe('solvable');
    expect(report.solutions.length).toBeGreaterThanOrEqual(2);
    expect(report.solutions[0].affectedFiles).toContain('src/services/checkoutService.ts');
    expect(report.historicalMatches.length).toBeGreaterThanOrEqual(1);
    expect(report.recommendation.caveat).toContain('not mathematical certainty');
  });

  test('never invents file paths and downgrades feasibility when Bitbucket is unavailable', async () => {
    const noRepoContext: RetrievedContext = {
      ...SAMPLE_RETRIEVED_CONTEXT,
      bitbucket: {
        status: {
          availability: 'unavailable',
          reason: 'Bitbucket credentials not configured.',
          itemCount: 0,
          checkedAt: new Date().toISOString(),
        },
        files: [],
        pullRequests: [],
        commits: [],
      },
    };

    const report = await analyseFeedback(noRepoContext, { llmProvider: null });
    expect(report.feasibility.status).not.toBe('solvable');
    expect(report.feasibility.missingEvidence.join(' ')).toContain('Bitbucket');
    for (const sol of report.solutions) {
      expect(sol.affectedFiles).toHaveLength(0);
    }
  });

  test('strips hallucinated file paths produced by an LLM provider', async () => {
    const hallucinatingProvider: LLMProvider = {
      name: 'mock-hallucinating-llm',
      async completeJson() {
        const fakeAssessment = {
          ...SAMPLE_ASSESSMENT,
          solutions: [
            {
              ...SAMPLE_ASSESSMENT.solutions[0],
              affectedFiles: [
                'src/services/checkoutService.ts', // real (in context)
                'src/hallucinated/nonExistentMagicFile.ts', // invented!
              ],
            },
            SAMPLE_ASSESSMENT.solutions[1],
          ],
        };
        return {
          text: JSON.stringify(fakeAssessment),
          providerName: 'mock-hallucinating-llm',
        };
      },
    };

    const report = await analyseFeedback(SAMPLE_RETRIEVED_CONTEXT, {
      llmProvider: hallucinatingProvider,
    });

    expect(report.providerUsed).toBe('mock-hallucinating-llm');
    expect(report.solutions[0].affectedFiles).toContain('src/services/checkoutService.ts');
    expect(report.solutions[0].affectedFiles).not.toContain(
      'src/hallucinated/nonExistentMagicFile.ts'
    );
    expect(report.openQuestions.join(' ')).toContain('prevent hallucination');
  });

  test('falls back safely when LLM returns malformed JSON', async () => {
    const brokenProvider: LLMProvider = {
      name: 'mock-broken-llm',
      async completeJson() {
        return { text: 'NOT VALID JSON {{{', providerName: 'mock-broken-llm' };
      },
    };

    const report = await analyseFeedback(SAMPLE_RETRIEVED_CONTEXT, {
      llmProvider: brokenProvider,
    });
    expect(report.status).toBe('assessment_ready');
    expect(report.providerUsed).toBe('deterministic-grounded');
  });

  test('prompt builder redacts customer emails and tokens before LLM invocation', () => {
    const sensitiveContext: RetrievedContext = {
      ...SAMPLE_RETRIEVED_CONTEXT,
      feedback: {
        ...SAMPLE_RETRIEVED_CONTEXT.feedback,
        description:
          'User john.doe@customer.org hit failure with token=sk-supersecret1234567890abcd',
      },
    };

    const { userPrompt } = buildAnalysisPrompts(sensitiveContext, []);
    expect(userPrompt).not.toContain('john.doe@customer.org');
    expect(userPrompt).not.toContain('sk-supersecret1234567890abcd');
    expect(userPrompt).toContain('[REDACTED_EMAIL]');
  });
});
