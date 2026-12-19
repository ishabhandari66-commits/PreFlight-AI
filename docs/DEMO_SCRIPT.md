# PreFlight AI — Live Demonstration Script & Verification Runbook

This runbook demonstrates all 20 MVP acceptance criteria end-to-end on a clean Jira Cloud development site.

## Pre-Demo Setup (2 minutes)
1. Ensure PreFlight AI is deployed and upgraded on your Jira dev site (`adityarwt000.atlassian.net`).
2. Confirm `PREFLIGHT_INTAKE_SECRET` is configured in Forge encrypted variables (`forge variables list -e development`).
3. Start the standalone Customer Feedback Demo Form:
   ```powershell
   $env:FORGE_WEBTRIGGER_URL = "<your-webtrigger-url>"
   $env:PREFLIGHT_INTAKE_SECRET = "<your-secret>"
   npm run demo:form
   ```
4. Open two browser tabs:
   - Tab 1: Customer Feedback Portal (`http://127.0.0.1:4040`)
   - Tab 2: Jira Project Board (`https://adityarwt000.atlassian.net`)

---

## Live Demo Flow (6–8 minutes)

### Scene 1 — Customer Feedback Without an Atlassian Account (Steps 1–2)
1. In Tab 1 (`http://127.0.0.1:4040`), click **Load Sample Payment Bug**, enter Feedback ID `fb-demo-101`, and click **Submit Feedback**.
2. Point out:
   - Customer requires **no Atlassian login**.
   - Demo server signs the payload server-side with **HMAC-SHA256** (`X-PreFlight-Signature` + `X-PreFlight-Timestamp`).
   - Confirmation returns a Jira issue key (e.g., `KAN-1`).
3. Click **Submit Feedback** a second time with the *same* Feedback ID (`fb-demo-101`):
   - Returns `duplicate: true` and the exact same Jira issue key — proving **idempotent intake**.

### Scene 2 — Automatic Trigger & Live Engineering Assessment Panel (Steps 3–7)
1. Switch to Tab 2 (Jira) and open the newly created issue.
2. Point out:
   - Original customer words are preserved verbatim in the Jira issue description AND inside the **PreFlight AI** issue panel.
   - PreFlight AI started **automatically** via `avi:jira:created:issue` — no developer clicked "Analyse".
   - Status header shows `Analysis Pending` → `Analysing` → `Assessment Ready` (click **Refresh** if still running asynchronously).
   - **Sources Consulted** badges explicitly show `Jira`, `Confluence`, and `Bitbucket` availability — and clearly display an **Incomplete Source Coverage** warning for any unavailable source (never faking data!).
3. Walk through the 4 tabs:
   - **Problem & Feasibility:** Problem summary, affected user journey, `Feasibility` status with reasoning, assumptions, missing evidence, Verified vs Hypothesis architecture boundaries, and Open Questions.
   - **Solutions:** Comparative comparison table (`DynamicTable`), Comparative Recommendation with explicit non-certainty caveat, and expandable Candidate Solution cards with verified code impact (zero invented file paths!), categorized risks, and 6-type validation plan.
   - **Historical Matches:** Initially empty on the first issue (or showing related Jira items).

### Scene 3 — Human Decision & Subtask Creation (Step 8)
1. Open the **Decision & Outcome** tab.
2. Select `option-1`, enter rationale: *"Mitigates payment-order inconsistency with high reversibility"*, check **Create Jira implementation & validation subtasks**, and click **Select Solution**.
3. Point out:
   - Status transitions to **Solution Selected**.
   - Decision audit trail updates and Jira subtasks are created.
   - **No repository code was modified and no PR was opened automatically.**
   - Self-generated subtasks (`preflight-subtask`) are automatically ignored by the trigger (no infinite loop).

### Scene 4 — Recording Implementation Outcome (Step 9)
1. Under **Record Implementation Outcome**, choose `Partially successful` (or `Successful`), enter:
   - Approach: `Added Idempotency-Key validation on checkout submission`
   - Changed files: `src/services/checkoutService.ts`
   - PR URL: `https://bitbucket.org/example/commerce/pull-requests/101`
   - Tests: `Duplicate checkout unit test, Slow 4G staging E2E test`
   - Summary: `Resolved duplicate charges; Apple Pay retry edge case still requires follow-up.`
2. Click **Save Outcome to Historical Repository**.
3. Status transitions to **Outcome Recorded** and persists to Forge Custom Entity Store (`historical-record`) as **Human-confirmed**.

### Scene 5 — Historical Learning on a Second Similar Issue (Acceptance #12 & #13)
1. Return to Tab 1 (`http://127.0.0.1:4040`), change Feedback ID to `fb-demo-102`, change title to *"Checkout spinner hangs and card gets charged without order"*, and submit.
2. Open the newly created second Jira issue and wait for automatic analysis to finish.
3. Open the **Historical Matches** tab:
   - Issue #1 appears automatically with its **Human-confirmed** outcome, match explanation, changed files, PR link, and **Correct Outcome** action!
