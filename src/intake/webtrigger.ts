import crypto from 'crypto';
import type {
  ApiError,
  CustomerFeedbackPayload,
  IssueRunState,
} from '../shared/types';
import { FeedbackIntakeRequestSchema } from '../shared/types';
import {
  authenticateIntakeRequest,
  getClientRateLimitBucket,
  type IntakeAuthConfig,
} from './auth';
import { PreFlightStore } from '../history/store';
import { JiraAdapter } from '../integrations/jiraAdapter';

export interface WebTriggerRequestLike {
  method?: string;
  headers?: Record<string, string[] | string | undefined>;
  body?: string;
  path?: string;
}

export interface WebTriggerResponseLike {
  statusCode: number;
  headers: Record<string, string[]>;
  body: string;
}

export interface IntakeDependencies {
  store: PreFlightStore;
  jiraAdapter: JiraAdapter;
  authConfig?: IntakeAuthConfig;
  maxPayloadBytes?: number;
  rateLimitPerMinute?: number;
}

const DEFAULT_MAX_PAYLOAD_BYTES = 32 * 1024; // 32 KB abuse limit

function jsonResponse(
  statusCode: number,
  payload: unknown,
  extraHeaders: Record<string, string[]> = {}
): WebTriggerResponseLike {
  return {
    statusCode,
    headers: {
      'Content-Type': ['application/json'],
      'X-Content-Type-Options': ['nosniff'],
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  correlationId: string,
  retryable = false,
  details?: Record<string, unknown>
): WebTriggerResponseLike {
  const body: ApiError = {
    code,
    message,
    correlationId,
    retryable,
    details,
  };
  return jsonResponse(statusCode, body);
}

/**
 * Core handler for the Forge Web Trigger (Step 2: Secure Feedback Intake).
 * - Enforces POST only
 * - Enforces payload size limit (abuse control)
 * - Authenticates via HMAC-SHA256 or Bearer token (with secret rotation)
 * - Applies per-client rate limiting
 * - Validates required fields with Zod
 * - Enforces idempotency on feedbackId (one feedback submission => one Jira issue)
 * - Preserves original customer feedback verbatim in Jira + KVS
 */
export async function handleFeedbackIntake(
  request: WebTriggerRequestLike,
  deps: IntakeDependencies
): Promise<WebTriggerResponseLike> {
  const correlationId = `intake-${crypto.randomUUID()}`;
  const method = (request.method || 'POST').toUpperCase();

  if (method !== 'POST') {
    return errorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      'Only POST requests are accepted for customer feedback intake.',
      correlationId
    );
  }

  const rawBody = request.body ?? '';
  const maxBytes = deps.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES;
  if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
    return errorResponse(
      413,
      'PAYLOAD_TOO_LARGE',
      `Feedback payload exceeds maximum allowed size of ${maxBytes} bytes.`,
      correlationId
    );
  }

  // 1. Authenticate incoming request
  const authConfig: IntakeAuthConfig = deps.authConfig ?? {
    primarySecret: process.env.PREFLIGHT_INTAKE_SECRET,
    secondarySecret: process.env.PREFLIGHT_INTAKE_SECRET_PREVIOUS,
  };
  const authResult = authenticateIntakeRequest(request.headers, rawBody, authConfig);
  if (!authResult.authenticated) {
    return errorResponse(
      401,
      'UNAUTHORIZED',
      authResult.reason ?? 'Unauthorized feedback intake request.',
      correlationId
    );
  }

  // 2. Abuse control: sliding window rate limiting
  const bucket = getClientRateLimitBucket(request.headers);
  const rateCheck = await deps.store.checkAndIncrementRateLimit(
    bucket,
    deps.rateLimitPerMinute ?? 30,
    60_000
  );
  if (!rateCheck.allowed) {
    return errorResponse(
      429,
      'RATE_LIMIT_EXCEEDED',
      'Too many feedback submissions. Please retry shortly.',
      correlationId,
      true,
      { resetAt: rateCheck.resetAt }
    );
  }

  // 3. Parse JSON safely
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return errorResponse(
      400,
      'INVALID_JSON',
      'Request body must be valid JSON.',
      correlationId
    );
  }

  // 4. Schema validation at module boundary
  const validation = FeedbackIntakeRequestSchema.safeParse(parsedJson);
  if (!validation.success) {
    return errorResponse(
      400,
      'VALIDATION_ERROR',
      'Feedback payload failed schema validation.',
      correlationId,
      false,
      { issues: validation.error.issues }
    );
  }

  const now = new Date().toISOString();
  const feedback: CustomerFeedbackPayload = {
    ...validation.data,
    feedbackId: validation.data.feedbackId ?? `fb-${crypto.randomUUID()}`,
    createdAt: validation.data.createdAt ?? now,
  };

  // 5. Idempotency check on unique feedbackId
  const existing = await deps.store.getFeedbackMapping(feedback.feedbackId);
  if (existing) {
    return jsonResponse(200, {
      status: 'duplicate_ignored',
      duplicate: true,
      feedbackId: feedback.feedbackId,
      issueId: existing.issueId,
      issueKey: existing.issueKey,
      correlationId,
      message: 'Feedback already received; returning existing Jira issue without creating duplicates.',
    });
  }

  // 6. Create Jira work item preserving original feedback verbatim
  try {
    const createdIssue = await deps.jiraAdapter.createFeedbackIssue(feedback);

    // Persist idempotency mapping immediately
    await deps.store.setFeedbackMapping({
      feedbackId: feedback.feedbackId,
      issueId: createdIssue.id,
      issueKey: createdIssue.key,
      createdAt: now,
    });

    // Persist initial run state (Feedback Received -> Analysis Pending)
    const initialState: IssueRunState = {
      issueKey: createdIssue.key,
      issueId: createdIssue.id,
      feedbackId: feedback.feedbackId,
      correlationId,
      status: 'feedback_received',
      originalFeedback: feedback,
      sourcesConsulted: {
        jira: 'checking',
        confluence: 'checking',
        bitbucket: 'checking',
      },
      decisions: [],
      retryCount: 0,
      updatedAt: now,
    };
    await deps.store.saveIssueRunState(initialState);

    return jsonResponse(201, {
      status: 'feedback_received',
      duplicate: false,
      feedbackId: feedback.feedbackId,
      issueId: createdIssue.id,
      issueKey: createdIssue.key,
      correlationId,
      message:
        'Customer feedback received and Jira work item created. PreFlight AI analysis will start automatically.',
    });
  } catch (error) {
    console.error(`[${correlationId}] Failed to create Jira issue during intake:`, error);
    return errorResponse(
      502,
      'JIRA_CREATE_FAILED',
      error instanceof Error ? error.message : 'Unable to create Jira work item.',
      correlationId,
      true
    );
  }
}

/**
 * Forge Web Trigger entry point exported from src/index.ts
 */
export async function webTriggerHandler(
  request: WebTriggerRequestLike
): Promise<WebTriggerResponseLike> {
  const store = new PreFlightStore();
  const jiraAdapter = new JiraAdapter();
  return handleFeedbackIntake(request, { store, jiraAdapter });
}
