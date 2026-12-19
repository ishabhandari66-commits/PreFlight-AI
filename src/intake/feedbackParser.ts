import type { CustomerFeedbackPayload, SeverityLevel } from '../shared/types';
import { CustomerFeedbackPayloadSchema } from '../shared/types';

export const PREFLIGHT_LABEL = 'preflight-ai';
export const CUSTOMER_FEEDBACK_LABEL = 'customer-feedback';

/**
 * Extracts plain text recursively from Atlassian Document Format (ADF) or plain string.
 */
export function extractTextFromAdf(node: unknown): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(extractTextFromAdf).filter(Boolean).join('\n');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
    if (Array.isArray(obj.content)) {
      const sep = obj.type === 'paragraph' || obj.type === 'listItem' ? '' : '\n';
      return obj.content.map(extractTextFromAdf).filter(Boolean).join(sep);
    }
  }
  return '';
}

/**
 * Formats preserved original customer feedback into a structured Atlassian Document Format (ADF)
 * body for the Jira issue description so human developers always see the exact customer words.
 */
export function buildJiraFeedbackAdf(feedback: CustomerFeedbackPayload): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [
    {
      type: 'panel',
      attrs: { panelType: 'info' },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'PreFlight AI Customer Feedback Intake', marks: [{ type: 'strong' }] },
            {
              type: 'text',
              text: ` | Feedback ID: ${feedback.feedbackId} | Source: ${feedback.source} | Product Area: ${feedback.productArea} | Reported Severity: ${feedback.severity}`,
            },
          ],
        },
      ],
    },
    {
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Original Customer Feedback (Preserved Verbatim)' }],
    },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: feedback.description }],
    },
  ];

  if (feedback.stepsToReproduce.length > 0) {
    content.push({
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Steps to Reproduce' }],
    });
    content.push({
      type: 'orderedList',
      content: feedback.stepsToReproduce.map((step) => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: step }],
          },
        ],
      })),
    });
  }

  if (feedback.additionalContext) {
    content.push({
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Additional Context' }],
    });
    content.push({
      type: 'paragraph',
      content: [{ type: 'text', text: feedback.additionalContext }],
    });
  }

  return {
    type: 'doc',
    version: 1,
    content,
  };
}

/**
 * Reconstructs a CustomerFeedbackPayload from a Jira issue (when created manually
 * or via an external channel without a pre-existing KVS intake record).
 */
export function extractFeedbackFromJiraIssue(issue: {
  id: string;
  key: string;
  fields?: {
    summary?: string;
    description?: unknown;
    labels?: string[];
    components?: Array<{ name?: string }>;
    priority?: { name?: string };
    created?: string;
  };
}): CustomerFeedbackPayload {
  const fields = issue.fields ?? {};
  const rawDescription = extractTextFromAdf(fields.description).trim();
  const title = (fields.summary || `Issue ${issue.key}`).trim();
  const description =
    rawDescription.length >= 10
      ? rawDescription
      : `${title} — no detailed description provided in Jira issue.`;

  const areaFromComponent = fields.components?.[0]?.name;
  const areaFromLabel = (fields.labels ?? []).find(
    (l) => l.startsWith('area:') || l.startsWith('product:')
  );
  const productArea =
    areaFromComponent ||
    (areaFromLabel ? areaFromLabel.split(':').slice(1).join(':') : undefined) ||
    'general';

  const priorityName = (fields.priority?.name ?? '').toLowerCase();
  let severity: SeverityLevel = 'unknown';
  if (priorityName.includes('highest') || priorityName.includes('critical')) severity = 'critical';
  else if (priorityName.includes('high')) severity = 'high';
  else if (priorityName.includes('medium')) severity = 'medium';
  else if (priorityName.includes('low')) severity = 'low';

  const candidate: CustomerFeedbackPayload = {
    feedbackId: `jira-${issue.key}`,
    source: 'jira-issue',
    productArea,
    title: title.length >= 3 ? title : `Issue ${issue.key}`,
    description,
    stepsToReproduce: [],
    severity,
    createdAt: fields.created ?? new Date().toISOString(),
  };

  return CustomerFeedbackPayloadSchema.parse(candidate);
}
