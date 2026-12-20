# PreFlight AI — Engineering Readiness, Code Impact & Historical Solution Intelligence

> **"Recommend the solution that addresses the current problem while introducing the least justified risk to the existing system."**

PreFlight AI is an Atlassian Forge application for Jira Cloud that analyses customer-reported problems **before** developers begin writing code. It is strictly a **decision-support system** — it never automatically modifies repositories, opens pull requests, merges code, or deploys changes.

---

## Architecture Overview

```
Customer Feedback Form (no Atlassian account required)
  └─ Server-side HMAC-SHA256 signed HTTPS POST ─▶ Forge Web Trigger (feedbackIntake)
       └─ Validates auth, size, rate limit, Zod schema, feedbackId idempotency
       └─ Preserves original customer words verbatim & creates Jira Work Item
            └─ avi:jira:created:issue ─▶ Automatic Forge Trigger (onIssueCreated)
                 └─ Eligibility check, loop prevention, issueId idempotency lock
                 └─ Pushes async job ─▶ Forge Queue (preflight-analysis-queue)
                      └─ Async Consumer (runAnalysisConsumer)
                           ├─ Jira REST API v3 (/rest/api/3/search/jql)
                           ├─ Confluence Cloud REST CQL Search (read-only)
                           ├─ Bitbucket Cloud REST v2 (strictly read-only GET)
                           ├─ Forge Custom Entity Store (historical-record)
                           └─ Grounded AI Analysis Engine (anti-hallucination validator)
                                └─ Saves validated 10-section report to Forge KVS
                                     └─ Jira UI Kit Issue Panel (@forge/react)
                                          ├─ Human Review (Select / Reject / Investigate / Subtasks)
                                          └─ Outcome Recording ─▶ Updates Historical Repository
```

---

## Repository Structure & Three-Person Ownership

| Path | Owner | Responsibility |
| --- | --- | --- |
| `manifest.yml`, `src/index.ts` | Member 1 (Forge & Jira Integration Lead) | Forge modules, storage entities, scopes, egress, wiring |
| `src/shared/types.ts`, `privacy.ts`, `fixtures.ts` | Member 1 (Shared Contract) | Canonical frozen TypeScript + Zod schemas, PII/secret redactor |
| `src/intake/` & `demo-feedback-form/` | Member 1 | Authenticated Forge Web Trigger, HMAC/Bearer auth, rate limiting, standalone demo form |
| `src/triggers/` | Member 1 | `avi:jira:created:issue` auto-trigger, idempotency locks, async queue consumer |
| `src/integrations/` | Member 1 | Jira, Confluence, and strictly read-only Bitbucket Cloud adapters |
| `src/analysis/` | Member 2 (AI & Engineering Analysis Lead) | Pluggable LLM provider, privacy-redacted prompt builder, anti-hallucination grounding validator, deterministic grounded fallback |
| `src/history/` | Member 2 + Storage | Forge Custom Entity Store (`historical-record`), KVS run-state store, symptom/fingerprint similarity ranking |
| `src/resolver/panelResolver.ts` | Shared Integration | Jira UI Kit resolver (`getPanelAssessment`, `retryAnalysis`, `submitHumanDecision`, `recordAssessmentOutcome`, `correctHistoricalOutcome`) |
| `src/panel/` | Member 3 (Jira UI & Workflow Lead) | Native Forge UI Kit (`@forge/react`) tabbed Engineering Assessment panel |
| `tests/` | Team | Jest unit, integration, security, anti-hallucination, and end-to-end tests |

---

## Prerequisites & Local Verification

1. **Node.js** (LTS 22.x / 24.x recommended) and **Forge CLI** (`npm i -g @forge/cli`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run static type checking, full Jest test suite, and Forge manifest lint:
   ```bash
   npm run typecheck
   npm test
   forge lint
   ```

---

## Deploying & Configuring on Jira Cloud (Development Site)

### 1. Deploy and Upgrade Installation
Because PreFlight AI adds `storage:app`, `write:jira-work`, `read:confluence-content.summary`, and read-only egress (`api.bitbucket.org`, `generativelanguage.googleapis.com`), the first deploy triggers a major version upgrade:

```bash
forge deploy -e development --approve MAJOR_VERSION_RULE
forge install --upgrade --site <your-site>.atlassian.net --product jira -e development
```

### 2. Configure Encrypted Runtime Variables (Never commit secrets!)
```bash
# Required for authenticated customer feedback Web Trigger intake
forge variables set --encrypt PREFLIGHT_INTAKE_SECRET "<strong-random-secret>" -e development

# Optional: zero-downtime secret rotation
forge variables set --encrypt PREFLIGHT_INTAKE_SECRET_PREVIOUS "<old-secret>" -e development

# Optional: target Jira project key (auto-discovers first accessible project if omitted)
forge variables set JIRA_PROJECT_KEY "PAY" -e development
forge variables set JIRA_SITE_URL "https://<your-site>.atlassian.net" -e development

# Optional: Read-only Bitbucket Cloud context
forge variables set BITBUCKET_WORKSPACE "<workspace>" -e development
forge variables set BITBUCKET_REPO_SLUG "<repo-slug>" -e development
forge variables set BITBUCKET_BRANCH "main" -e development
forge variables set --encrypt BITBUCKET_ACCESS_TOKEN "<read-only-repo-token>" -e development

# Optional: Free-tier / BYOK LLM API (Gemini)
forge variables set --encrypt GEMINI_API_KEY "<your-gemini-api-key>" -e development
forge variables set GEMINI_MODEL "gemini-2.5-flash" -e development
```

*(Note: If no external LLM API key is configured, PreFlight AI automatically runs its deterministic, strictly evidence-grounded analysis engine with zero hallucinated file paths.)*

### 3. Generate the Web Trigger URL
```bash
forge webtrigger create
```
Select your Jira development installation and the `preflight-feedback-intake` module.

### 4. Start the Standalone Customer Feedback Demo Form
```bash
# PowerShell
$env:FORGE_WEBTRIGGER_URL = "https://<generated-webtrigger-url>"
$env:PREFLIGHT_INTAKE_SECRET = "<same-strong-random-secret>"
npm run demo:form
```
Open `http://127.0.0.1:4040` in any browser — no Atlassian account required.

---

## Security & Reliability Controls

* **Authenticated Intake:** Rejects unauthenticated POSTs (`401`), enforces HMAC-SHA256 signature + 5-minute replay window (with primary/secondary secret rotation), caps body size at 32 KB (`413`), and applies per-client sliding rate limits (`429`).
* **Idempotency & Loop Guard:** Deduplicates retried feedback submissions by `feedbackId` and duplicate Jira triggers by `issueId`. Automatically ignores subtasks and `preflight-subtask` labeled items.
* **Anti-Hallucination Grounding:** Validates all LLM JSON against Zod schemas, strips any file path not observed in Bitbucket or verified historical records, downgrades feasibility when repository access is unavailable, and clearly labels `Confirmed`, `Likely`, and `Unknown`.
* **Privacy:** Redacts emails, Bearer tokens, API keys, phone numbers, and card-like numbers before logging or constructing LLM prompts.
* **Human-in-the-Loop Boundary:** Never commits code, opens PRs, or deploys changes automatically.
