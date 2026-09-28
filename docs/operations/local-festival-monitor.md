# Local Codex festival monitor

Chosen runner: a project-scoped Codex scheduled task using ChatGPT sign-in and
included subscription usage. There is no separately billed OpenAI API runner.
The same Renfo contracts and provider-neutral prompt can support a later Grok
trial; keep only one runner submitting proposals for a given pilot at a time.

The reusable project skill is `.agents/skills/renfo-monitor/SKILL.md`. Invoke
`$renfo-monitor` from the Renfo project for a manual run once authentication is
configured. Scheduled runs should use this skill in the local project and start
with only IDs 1, 2, 3, 70 and 77, at most five festivals per run.

Proposed cadence: Monday and Thursday at 10:00 AM America/Chicago. The desktop
computer must be awake, connected, and running Codex. This wake-up cadence does
not override per-festival next-check dates. Keep the automation paused until a
manual authenticated smoke test succeeds.

## Setup remaining before activation

1. Sign into the intended ChatGPT/Codex account. This is recommended for intended
   usage ownership and predictable operation, not because Renfo's account or
   project files depend on that OpenAI identity. Verify the schedule after an
   account switch; do not assume it migrated or is isolated by account.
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
4. Test one authenticated manual run: live API reads, proposal submission if
   supported by evidence, check recording, duplicate handling and human review.
5. Activate the paused schedule and review its first results. Stay within included
   usage; do not enable paid credits or API fallback automatically.

The skill intentionally stops when credentials/storage are absent. Creating a
paused automation is preparation, not evidence that unattended monitoring works.

## Helper commands (from the repository root)

Interactive setup in your own PowerShell window (not an agent tool terminal):

```powershell
powershell -NoProfile -File C:\Developer\Renfo\api\scripts\monitor-vault.ps1 -Action connect-email
```

After success, report only that setup completed. The agent can verify with
`status` and `begin`. Setup holds the monitor run lock and releases it on exit;
if the process is forcibly killed, confirm its recorded PID has stopped before
recovering the lock. Scheduling remains paused until the pilot is reviewed.

```powershell
node api/scripts/renfo-monitor.js status
node api/scripts/renfo-monitor.js begin
node api/scripts/renfo-monitor.js read RUN_ID '/api/v1/festivals/1/seasons?limit=100&offset=0'
node api/scripts/renfo-monitor.js stage RUN_ID '/api/v1/schedule-submissions' C:\path-outside-repo\proposal.json
node api/scripts/renfo-monitor.js send RUN_ID REQUEST_KEY
node api/scripts/renfo-monitor.js end RUN_ID
```

`begin` verifies authentication and returns a non-secret run ID. Retain it through
research and all requests, and end it in cleanup. Reads return one API page;
follow `nextOffset` yourself. Stage validates using the backend's actual shared
validators and writes the exact JSON plus a UUID to disk before any HTTP write.
`send` returns the completed submission/check, reuses the saved UUID after an
uncertain outcome, and never resends completed or blocked requests. Persist a
monitoring check separately after a proposal succeeds, using its returned ID.
Only proposal/check POST routes and public/own read routes are allowed; the
pilot write allowlist is fixed to 1, 2, 3, 70, 77. No admin route is supported.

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
bot session and manual pilot subsequently succeeded on 2026-09-28 UTC; see the
[pilot handoff](schedule-rollout-status.md#manual-pilot-and-work-pc-handoff--2026-09-28-utc).
Scheduling remains paused pending human review and explicit activation.

References: [Codex scheduling](https://learn.chatgpt.com/docs/automations),
[subscription usage](https://learn.chatgpt.com/docs/pricing),
[Renfo monitoring API](../../api/contracts/festival-monitoring.md).
