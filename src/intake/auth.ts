import crypto from 'crypto';

export interface IntakeAuthConfig {
  /** Primary shared secret for HMAC-SHA256 signature or Bearer token validation */
  primarySecret?: string;
  /** Optional secondary secret to support zero-downtime secret rotation */
  secondarySecret?: string;
  /** Max clock skew in ms for HMAC timestamp replay protection (default 5 min) */
  maxTimestampSkewMs?: number;
}

export interface IntakeAuthResult {
  authenticated: boolean;
  method?: 'hmac-sha256' | 'bearer';
  reason?: string;
}

function getHeader(
  headers: Record<string, string[] | string | undefined> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v[0];
      return v;
    }
  }
  return undefined;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates an HMAC-SHA256 signature for server-to-server feedback submission:
 * signature = hex(HMAC-SHA256(secret, `${timestamp}.${rawBody}`))
 */
export function computeFeedbackSignature(
  rawBody: string,
  timestamp: string,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

/**
 * Validates incoming Forge Web Trigger requests.
 * Supports:
 *  1) HMAC-SHA256 signed requests via `X-PreFlight-Signature` + `X-PreFlight-Timestamp`
 *  2) Trusted server-to-server `Authorization: Bearer <secret>` or `X-PreFlight-Token`
 * Supports primary + secondary secret for zero-downtime secret rotation.
 * Never allows unauthenticated write-capable requests.
 */
export function authenticateIntakeRequest(
  headers: Record<string, string[] | string | undefined> | undefined,
  rawBody: string,
  config: IntakeAuthConfig
): IntakeAuthResult {
  const secrets = [config.primarySecret, config.secondarySecret].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0
  );

  if (secrets.length === 0) {
    return {
      authenticated: false,
      reason:
        'Intake authentication secret is not configured on the server (set PREFLIGHT_INTAKE_SECRET via encrypted Forge variables).',
    };
  }

  // 1. Prefer HMAC-SHA256 signature + timestamp replay check
  const signatureHeader = getHeader(headers, 'x-preflight-signature');
  const timestampHeader = getHeader(headers, 'x-preflight-timestamp');

  if (signatureHeader) {
    if (!timestampHeader) {
      return {
        authenticated: false,
        reason: 'Missing X-PreFlight-Timestamp header for HMAC verification.',
      };
    }

    const tsMs = /^\d+$/.test(timestampHeader)
      ? Number(timestampHeader) * (timestampHeader.length <= 10 ? 1000 : 1)
      : Date.parse(timestampHeader);

    if (Number.isNaN(tsMs)) {
      return {
        authenticated: false,
        reason: 'Invalid X-PreFlight-Timestamp format.',
      };
    }

    const maxSkew = config.maxTimestampSkewMs ?? 5 * 60 * 1000;
    if (Math.abs(Date.now() - tsMs) > maxSkew) {
      return {
        authenticated: false,
        reason: 'Request timestamp outside allowed replay window.',
      };
    }

    const providedHex = signatureHeader.replace(/^sha256=/i, '').trim();
    for (const secret of secrets) {
      const expectedHex = computeFeedbackSignature(rawBody, timestampHeader, secret);
      if (timingSafeEqualString(providedHex, expectedHex)) {
        return { authenticated: true, method: 'hmac-sha256' };
      }
    }

    return {
      authenticated: false,
      reason: 'Invalid HMAC signature.',
    };
  }

  // 2. Fallback: trusted server-to-server Bearer token / X-PreFlight-Token
  const authHeader = getHeader(headers, 'authorization');
  const tokenHeader = getHeader(headers, 'x-preflight-token');
  const candidateToken = authHeader?.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : tokenHeader?.trim();

  if (candidateToken) {
    for (const secret of secrets) {
      if (timingSafeEqualString(candidateToken, secret)) {
        return { authenticated: true, method: 'bearer' };
      }
    }
    return {
      authenticated: false,
      reason: 'Invalid bearer token.',
    };
  }

  return {
    authenticated: false,
    reason: 'Missing authentication credentials (X-PreFlight-Signature or Authorization Bearer).',
  };
}

export function getClientRateLimitBucket(
  headers: Record<string, string[] | string | undefined> | undefined
): string {
  const forwarded = getHeader(headers, 'x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const sourceHeader = getHeader(headers, 'x-preflight-source');
  return sourceHeader || 'default-client';
}
