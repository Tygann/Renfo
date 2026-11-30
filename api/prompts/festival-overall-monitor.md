# Renfo festival information monitor

This is the default manual monitoring request. Read `festival-monitor.md` and
`festival-details-monitor.md` for the rules of their respective fields. Treat a
festival's schedule and listing as one research task and one festival edit
submission. Keep fingerprints and next-check state in their existing separate
scopes. The bot submits proposals for human review and never approves or
publishes them.

## Full sweep or due batch

For an explicitly requested full catalog sweep, call `begin-full`, then both
queues and `progress`. Research every returned unique ID in that same sweep,
record each festival's complete field audit, and submit supported changes and
both monitoring checks. Recheck `progress` as needed and continue until
`remainingUnique=0` using the same run ID across turns. Full mode includes
festivals with future next-check times. If interrupted, inspect `status`,
pending request keys, and `progress` before resuming. The audit template must
be assessed field by field. For every `confirmed` field, record what the direct
source confirms in the notes. Use `unverified` for blank values or evidence
gaps. Do not call `end` after only the first group.

For an ordinary due batch, use `node api/scripts/renfo-monitor.js` for every Renfo API operation. Check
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

Submit at most one `/api/festival-edits` proposal per festival researched in a run,
and only when direct evidence supports a change.
Use `proposedChanges` for listing identity, contact, location, description,
social, and listing ticket fields. When a schedule change is supported, include
the full normalized schedule proposal in `scheduleProposal` in that same edit;
use `{}` for `proposedChanges` if only the schedule changed. The legacy flat
`dateBegin`, `dateEnd`, `timeBegin`, and `timeEnd` are display projections and
must never appear in `proposedChanges`. The review screen and approval then
handle the entire festival edit as one decision. Flag asset/logo/map changes
and new festivals for human follow-up.

For a submitted schedule check, set `scope=schedule`, `outcome=submitted`, and
`editSubmissionId` to the returned edit UUID; leave `submissionId=null`.
For a submitted detail check, use that same edit UUID in `editSubmissionId`.
Record checks only for the scopes actually researched. Compare prior pending
and rejected submissions in both the edit and legacy schedule collections.

Stage and send each proposal and monitoring check with the helper's durable
request key. End the run in cleanup. For a full sweep, call `report RUN_ID`
afterward; it reads the saved audits and request journal without starting a
new run. Report unique festivals selected and searched, scope-specific checks
and proposals, confirmed/changed/conflicting/unverified field totals, schedule
gaps, review-first submissions, and the remaining due backlog. Never describe
an unverified field as checked and correct. Published changes must remain zero.
Do not activate an automation or start another computer's runner.
