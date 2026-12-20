/**
 * Privacy & secret redaction utilities.
 * Ensures customer PII, API tokens, credentials, and keys are stripped
 * before logging or sending context to an LLM prompt.
 */

const SECRET_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // Email addresses
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  // Bearer / Authorization tokens
  {
    pattern: /\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*\b/gi,
    replacement: '$1[REDACTED_TOKEN]',
  },
  // API keys / secrets / tokens in key=value or key: value forms
  {
    pattern:
      /\b(api[_-]?key|secret|token|password|passwd|access[_-]?token|private[_-]?key)\s*[:=]\s*['"]?[A-Za-z0-9\-._~+/=]{6,}['"]?/gi,
    replacement: '$1=[REDACTED_SECRET]',
  },
  // Atlassian / GitHub / OpenAI / AWS / Stripe-like key prefixes
  {
    pattern: /\b(ATATT[A-Za-z0-9_\-=]{10,}|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9\-_]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{30,})\b/g,
    replacement: '[REDACTED_KEY]',
  },
  // Credit card-like sequences (13-19 digits with optional separators)
  {
    pattern: /\b(?:\d[ -]*?){13,19}\b/g,
    replacement: '[REDACTED_NUMBER]',
  },
  // Phone numbers (international or standard 10-digit formats)
  {
    pattern: /\b(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    replacement: '[REDACTED_PHONE]',
  },
];

export function redactSensitiveText(input: string): string {
  if (!input) return '';
  let output = input;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

export function truncateText(input: string, maxChars: number): string {
  if (!input || input.length <= maxChars) return input;
  return `${input.slice(0, Math.max(0, maxChars - 15))}...[truncated]`;
}

export function sanitizeForPrompt(input: string, maxChars = 4000): string {
  return truncateText(redactSensitiveText(input), maxChars);
}
