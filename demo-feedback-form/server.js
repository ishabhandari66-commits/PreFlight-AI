/**
 * Lightweight standalone Customer Feedback Demo Server.
 * - Customers need NO Atlassian account.
 * - Keeps the HMAC-SHA256 signing secret strictly on the server (never exposed in browser JS).
 * - Forwards validated feedback over HTTPS to the Forge Web Trigger URL.
 *
 * Environment variables:
 *   FORGE_WEBTRIGGER_URL      - HTTPS URL returned by `forge webtrigger create`
 *   PREFLIGHT_INTAKE_SECRET   - Shared secret matching the encrypted Forge variable
 *   DEMO_FORM_PORT            - Optional port (default: 4040)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.DEMO_FORM_PORT || 4040);
const WEBTRIGGER_URL = process.env.FORGE_WEBTRIGGER_URL || '';
const INTAKE_SECRET = process.env.PREFLIGHT_INTAKE_SECRET || '';
const HTML_PATH = path.join(__dirname, 'index.html');

function signPayload(rawBody, timestamp, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, {
      ok: true,
      webTriggerConfigured: Boolean(WEBTRIGGER_URL),
      secretConfigured: Boolean(INTAKE_SECRET),
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/feedback') {
    if (!WEBTRIGGER_URL || !INTAKE_SECRET) {
      sendJson(res, 503, {
        code: 'DEMO_SERVER_UNCONFIGURED',
        message:
          'Set FORGE_WEBTRIGGER_URL and PREFLIGHT_INTAKE_SECRET environment variables before submitting live feedback.',
      });
      return;
    }

    let rawBody = '';
    for await (const chunk of req) {
      rawBody += chunk;
      if (Buffer.byteLength(rawBody, 'utf8') > 32 * 1024) {
        sendJson(res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'Feedback exceeds 32 KB limit.' });
        return;
      }
    }

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signPayload(rawBody, timestamp, INTAKE_SECRET);

    try {
      const upstream = await fetch(WEBTRIGGER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-PreFlight-Timestamp': timestamp,
          'X-PreFlight-Signature': `sha256=${signature}`,
          'X-PreFlight-Source': 'demo-feedback-form',
        },
        body: rawBody,
      });

      const responseText = await upstream.text();
      res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
      res.end(responseText);
    } catch (error) {
      sendJson(res, 502, {
        code: 'UPSTREAM_ERROR',
        message: error instanceof Error ? error.message : 'Failed to reach Forge Web Trigger.',
      });
    }
    return;
  }

  sendJson(res, 404, { code: 'NOT_FOUND', message: 'Route not found.' });
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`PreFlight AI Demo Feedback Form running at http://127.0.0.1:${PORT}`);
    if (!WEBTRIGGER_URL || !INTAKE_SECRET) {
      console.log(
        'NOTE: Set FORGE_WEBTRIGGER_URL and PREFLIGHT_INTAKE_SECRET to forward submissions to your Forge Web Trigger.'
      );
    }
  });
}

module.exports = { server, signPayload };
