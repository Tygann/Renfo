# Renfo festival information monitor

This is the default manual monitoring request. Read `festival-monitor.md` and
`festival-details-monitor.md` for the rules of their respective fields. Treat a
festival's schedule and listing as one research task for the user, while keeping
their proposals, fingerprints, and next-check state in their existing separate
scopes. The bot submits proposals for human review and never approves or
publishes them.

## One run, one batch

Use `node api/scripts/renfo-monitor.js` for every Renfo API operation. Check
`status`, resolve pending journal requests with their original keys, then call
`begin` once. Call both `queue RUN_ID` and `queue-details RUN_ID` with the same
run ID. Each returns up to ten candidates, so their union can contain twenty.
Research **at most ten unique festivals total** in this run, not ten per scope.
Start with festivals present in both queues, then take due candidates from each
queue so neither scope starves. Favor active or imminent festivals within that
selection. Do not research an unselected festival. Queue selection alone is not
a completed check; unresearched candidates stay due for a later run.

For each chosen festival, use the same organizer and venue research to assess
all eligible fields. Check its schedule if it is in the schedule queue; check
its listing details if it is in the detail queue. If it is in both, assess both
before moving to another festival. Reuse direct sources and retrieval work, but
compare the appropriate pending/rejected proposals and fingerprints separately.
Record a check in **each scope actually researched**, even if unchanged. Never
advance a scope merely because the other was checked.

Submit season dates, opening days, hours, timezone, and season ticket URL via
`/api/v1/schedule-submissions`; submit listing identity, contact, location,
description, social, and listing ticket fields via `/api/festival-edits`. The
legacy flat `dateBegin`, `dateEnd`, `timeBegin`, and `timeEnd` are display
projections and must not be sent through a festival edit. A finding that spans
both models may require two linked-by-notes proposals; do not force it into one
API payload. Flag asset/logo/map changes and new festivals for human follow-up.

Stage and send each proposal and monitoring check with the helper's durable
request key. End the run in cleanup. Report unique festivals selected and
searched, scope-specific checks and proposals, unresolved findings, and the
remaining due backlog. Published changes must remain zero. Do not activate an
automation or start another computer's runner.
