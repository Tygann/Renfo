# Local Codex festival monitor

Chosen runner: an on-demand Codex chat in the Renfo project using ChatGPT sign-in
and included subscription usage. There is no separately billed OpenAI API runner.
The same Renfo contracts and provider-neutral prompt can support a later Grok
trial; keep only one runner submitting proposals at a time.

The reusable project skill is `.agents/skills/renfo-monitor/SKILL.md`. In a Codex
chat opened in this repository, say: "Use $renfo-monitor to check the next due
batch of festivals for any updated or incorrect information, including schedules
and listing details, and submit evidence-backed proposals for my review." The
run reads the full live catalog and both saved check scopes. It calls `queue`
and `queue-details` under one run ID, then researches at most ten **unique**
festivals total. A festival due in both scopes is researched once and checked
in both. It sends one festival edit proposal containing listing and schedule
changes supported by that research. The bot does not approve or publish.
It reads saved checks, fingerprints, and prior submissions before proposing.
There is no automatic wake-up in manual mode. Repeated manual runs advance
through the never-checked backlog. One chat request researches one batch.

An explicitly requested full catalog sweep uses `begin-full` once. It freezes
all live catalog IDs in both queues, including festivals whose ordinary
next-check time is in the future. `progress` presents every unfinished ID in
one list, and the same run continues until every festival has both checks.
This is an interactive Codex research workflow: the Node helper handles API
access, journaling, and progress, while Codex researches organizer evidence.
The sweep may span turns using the same active run ID after confirming no old
process remains. Keep automatic scheduling paused.

For a focused run, ask specifically for schedules or listing details. Those
use `api/prompts/festival-monitor.md` or
`api/prompts/festival-details-monitor.md`, respectively. Review proposals in
the existing Review Submissions screen. Asset changes are flagged, not uploaded.

The original PC's Monday/Thursday automation remains paused. This PC has no
local automation configuration. Keep only one computer running the monitor at
a time. A schedule is optional and should be activated only on explicit request.

## Manual-run setup and safeguards

1. Sign into the intended ChatGPT/Codex account for usage ownership. No API
   billing or paid fallback is configured.
2. Provision a refreshable session for `support@renfo.app` through the interactive
   `api/scripts/monitor-vault.ps1 -Action connect-email` command. This requests a
   fresh sign-in email without creating a new account. Copy the email's original
   sign-in link without opening it, then paste it only into the hidden local
   PowerShell prompt. Do not paste it into chat, a command argument, or a file.
   The helper accepts only the project's direct Supabase magic link, exchanges
   it at the fixed verification endpoint, verifies bot UUID/email/user role,
   and saves the session in the existing DPAPI vault. It never follows redirects.
   Used, expired, or email-provider-wrapped links fail closed; request a fresh
   link if needed. No password is required or assigned. If a password is already
   known, `-Action connect` remains available with a private password prompt.
   Run interactive setup only while no monitor process is running. Its
   regular-user role has already been verified. A confirmed email alone does
   not supply a session to an unattended task. Never extract an administrator's
   existing browser session or give the monitor a service-role key.
3. The implemented helper stores credentials encrypted with Windows DPAPI for
   the current Windows user in `%LOCALAPPDATA%\Renfo\monitor\session.dpapi` and
   request journals under its `journal` directory. Do not copy these into Git.
   Re-provision credentials on a different Windows user/computer. The helper
   rotates the refresh token before sending application requests and verifies
   the configured bot UUID and regular-user profile. Tokens stay in host memory
   and internal subprocess pipes, never in model output or command arguments.
4. The authenticated five-festival pilot verified live reads, proposal submission,
   monitoring checks, local duplicate replay and human approval. Before each
   further run, inspect `status`, resolve any pending journal request with its
   original key, and read the remote proposals and saved monitoring state.

The skill intentionally stops when credentials/storage are absent. Creating a
paused automation is unnecessary for on-demand monitoring.

## Codex Cloud provisioning

The Cloud runner uses the same CLI and audit commands as Windows. The Worker
requires `RENFO_MONITOR_JOURNAL_SECRET` (a random 32-byte base64url credential)
and `RENFO_MONITOR_BOT_PASSWORD` (the dedicated regular-user bot's password).
Enter the password directly in the Worker secret settings. Use the same random
journal credential in the Worker and the private Codex Cloud HTTP secret.
Scope that HTTP secret to `www.renfo.app` and the monitoring journal and bot
gateway routes. Expose the HTTP secret's placeholder to the CLI as
`RENFO_MONITOR_CLOUD_CREDENTIAL`. Use a Node runtime configured to honor the
environment's HTTP proxy. Never put real values in scripts or tracked files.

Before live monitoring, check `status`, verify bot authentication with `begin`,
and verify that a separate Cloud task can read the same run ID. Close the test
run with `end` before starting a full sweep. The private journal stores exact
request IDs before `send`. Do not run the Windows and Cloud monitors together.

After updating the saved Cloud environment, verify `status` in a fresh Renfo
Cloud chat. If it reports the Windows-only helper, check the clean checkout
against GitHub `main` and refresh the saved snapshot before using that chat for
monitoring. The journal can keep a run open while the chat is idle. Use
`progress RUN_ID` for the verified completed and total counts, and resume the
same ID in an idle chat. Reserve full sweeps for explicit audits and use due
batches for routine upkeep.

## Helper commands (from the repository root)

Interactive setup in your own PowerShell window (not an agent tool terminal):

```powershell
powershell -NoProfile -File C:\Developer\Renfo\api\scripts\monitor-vault.ps1 -Action connect-email
```

After success, report only that setup completed. The agent can verify with
`status` and `begin`. Setup holds the monitor run lock and releases it on exit;
if the process is forcibly killed, confirm its recorded PID has stopped before
recovering the lock. Scheduling remains paused in manual mode.

```powershell
node api/scripts/renfo-monitor.js status
node api/scripts/renfo-monitor.js begin
node api/scripts/renfo-monitor.js begin-full
node api/scripts/renfo-monitor.js queue RUN_ID
node api/scripts/renfo-monitor.js queue-details RUN_ID
node api/scripts/renfo-monitor.js progress RUN_ID
node api/scripts/renfo-monitor.js report RUN_ID
node api/scripts/renfo-monitor.js audit-template RUN_ID FESTIVAL_ID
node api/scripts/renfo-monitor.js audit RUN_ID C:\path-outside-repo\festival-audit.json
node api/scripts/renfo-monitor.js read RUN_ID '/api/v1/festivals/1/seasons?limit=100&offset=0'
node api/scripts/renfo-monitor.js stage RUN_ID '/api/festival-edits' C:\path-outside-repo\edit.json
node api/scripts/renfo-monitor.js send RUN_ID REQUEST_KEY
node api/scripts/renfo-monitor.js end RUN_ID
node api/scripts/renfo-monitor.js abort RUN_ID
```

`begin` verifies authentication and returns a non-secret run ID. Each queue reads
the live catalog and its own saved monitoring state pages, saves one immutable
selection of up to ten due festivals for that run, and returns coverage counts.
An overall run uses both queues but researches no more than ten unique festivals.
Choose either `begin` or `begin-full` for one run; never call both.
`begin-full` uses the same verified bot and lock but selects the complete live
catalog in each queue. Queue files are immutable for that run; later catalog
additions belong to a later sweep. `progress` counts completed checks from this
run's durable journal and returns all unique unfinished IDs with their
remaining scopes. It does not submit or publish anything.
`report` works during or after a saved full sweep without authentication or a
run lock. It summarizes confirmed, changed, conflicting, and unverified fields,
schedule gaps, completed checks, proposal IDs, and a review-first list for
identity, contact, location, ticket, closure, or conflicting claims. Its rows
are a review aid; they do not certify unverified fields as correct.
`audit-template` returns the editable-field checklist. For each field, fill
the saved `currentValue`, intended `proposedValue`, `status` (`confirmed`,
`change`, `unverified`, or `conflict`), direct `sourceUrls`, and notes. The
template prepopulates current values from the live feed. Assess the schedule as
`checked`, `unverified`, or `conflict`. `audit` validates the snapshot against
the live feed and stores it in the local journal. Full-sweep proposals and checks
require this audit; proposed listing values must match it. Report unavailable
evidence as a gap; a blank or inaccessible
source does not verify a field. Store prepared audit JSON outside Git.
`end` refuses an incomplete full sweep. If a sweep must be abandoned, use
`abort` after confirming no process or write still owns it; the audit and
request journals remain available for inspection.
Only selected festival IDs can be staged in that run. Retain the run ID through
research and all requests, and end it in cleanup. Reads return one API page;
follow `nextOffset` yourself. Stage validates using the backend's actual shared
validators and writes the exact JSON plus a UUID to disk before any HTTP write.
`send` returns the completed submission/check, reuses the saved UUID after an
uncertain outcome, and never resends completed or blocked requests. Persist a
monitoring check separately after a proposal succeeds, using its returned ID.
Only festival edit, legacy schedule proposal, and check POST routes and public/own read routes are allowed; the
write targets must belong to that run's selected live-catalog batch. No admin
route is supported. Existing pending journal requests can still be retried with
their original keys before staging new work.

Do not call the vault's internal `read` action directly: its stdout is a private
pipe consumed by the Node helper. Do not print credentials, inspect unrelated
sessions, send sign-in emails, or run `connect` from an unattended task.

The run lock prevents overlapping local runs, not another computer or provider.
The auth/write locks also serialize token rotation and writes. After a crash,
`status` shows the active run and pending request keys. Verify the old process is
stopped before releasing a stale run with `end RUN_ID`. An `auth.lock` or
`journal/sending.lock` left by a killed process requires operator inspection and
removal of that specific lock only. Never delete pending JSON to resolve a lock:
retry its saved key after authentication is restored. A crash during refresh
rotation may require interactive sign-in again. Do not automatically bypass locks.

HTTP 409 and other non-retryable 4xx writes are marked blocked for review. Network,
429 and 5xx failures retain the pending request. Do not create another request to
work around an uncertain response. Status 401 gets one refresh/retry on writes;
reads also get one refresh/retry on 401, then stop the run. API redirects are rejected so bearer
tokens cannot be forwarded to a different origin. Website browsing must use the
ordinary research tools, never this authenticated helper.

Tests use synthetic credentials in temporary directories to verify DPAPI
encryption, atomic token replacement, and email-link identity checks. A live
bot session and manual pilot succeeded on 2026-09-28 UTC; see the
[pilot handoff](schedule-rollout-status.md#manual-pilot-and-work-pc-handoff--2026-09-28-utc).
Both pilot proposals were approved on 2026-09-28 UTC. Scheduling remains inactive.

## Listing-detail rollout, 2026-09-28

Migration 023 was applied to the Renfo Supabase project through its SQL Editor.
It creates an independent `details` monitoring scope without changing existing
schedule check records. Cloudflare Workers Builds deployed the matching Worker
from `main` on 2026-09-28 after `api/.node-version` pinned the build to Node 22.
The live `scope=details` state read returned its own empty queue, and a manual
detail pilot submitted Maryland Renaissance Festival edit
`15cf298e-6479-4efc-97ea-b140cc878125` for human review. Its submitted
detail check is saved with the next check on 2026-10-12 UTC. No listing edit was
published. The run ended with no active lock or pending journal requests.
This PC's Wrangler login belongs to a different Cloudflare account, so future
deployments should use the existing `main` Workers Build. Do not create a
replacement KV namespace or alter production bindings to bypass that mismatch.

## Unified edit rollout, 2026-09-29

Migrations 024 and 025 were applied to the Renfo production database through
the SQL Editor in order. The new edit schedule column, linked schedule column,
approval RPC, and monitoring reference logic were verified in production.
Existing standalone schedule submissions remain reviewable. Commit `3d40f35`
deployed to the `www.renfo.app` Pages site and the `renfo-api` Worker. The first
Worker build failed because it read the repository root Node 20 setting;
`NODE_VERSION=22` was saved as a Workers Builds variable and the retry succeeded.
The bare `renfo.app` host redirects to `https://www.renfo.app/` with HTTP 301;
`www.renfo.app` is the Pages site for the live client. Monitoring remains
manual and paused.

## Full-sweep preparation

The local helper supports an explicit `begin-full` run, durable field audits,
full-catalog progress, and `end` protection against incomplete sweeps.
Migration `20260929_026_festival_abbreviation_edits.sql` and the matching Worker
validator change must be deployed before submitting abbreviation edits. Apply
the migration first, then deploy the Worker through the existing `main` Workers
Build; this PC's Wrangler login is not the production Cloudflare account.
Check existing pending edits before starting the sweep and do not duplicate
them. The four detail proposals from the 2026-09-29 manual batch were pending
at the time of this change.

References: [Codex scheduling](https://learn.chatgpt.com/docs/automations),
[subscription usage](https://learn.chatgpt.com/docs/pricing),
[Renfo monitoring API](../../api/contracts/festival-monitoring.md).
