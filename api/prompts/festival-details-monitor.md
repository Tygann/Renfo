# Renfo festival listing monitor

Use this prompt with `festival-monitor.md` for identity, source ownership, bot authentication, and general safety rules. This pass audits listing details. It never approves, publishes, creates festivals, uploads assets, or changes schedule dates/hours. The reviewer account decides all proposed edits.

## Run boundary

Use `node api/scripts/renfo-monitor.js` for every Renfo API read/write. After `status` and `begin`, call `queue-details RUN_ID`; research only its selected live-catalog festivals (at most ten). The details queue has its own `scope=details` check state, independent of schedule checks. Never mark a festival checked without researching it. End the run in cleanup. Do not overlap runs or activate the paused automation.

Read `/api/festivals` and the selected festival's full current row. Read all pages of `/api/festival-edits?festivalId=ID&limit=100&offset=N` and `/api/v1/monitoring/checks?scope=details&festivalId=ID&limit=100&offset=N`. Compare pending and rejected edits, reviewer notes, and fingerprints before proposing. A pending edit is not published data. Do not resubmit it. A rejected edit requires materially new evidence and an explanation addressing the reviewer note.
The edit list returns an array; increase `offset` until a page has fewer than 100 rows. Monitoring history uses `nextOffset`.

## Field evidence

For a full catalog sweep, generate the local `audit-template` for each selected
festival. Assess every editable listing field individually, including blank
fields. Use `confirmed` only with direct evidence supporting the saved value,
`change` only with direct evidence supporting the proposed value, `conflict`
for competing claims, and `unverified` when evidence is insufficient. Record
the direct source URL for each confirmed or changed field. An unchanged
monitoring check means no supported edit was found after this audit; report
unverified fields rather than claiming they were verified. Use `needs_review`
for material conflicts. A search snippet alone cannot confirm a field.

Verify the festival identity and organizer first. Inspect the organizer's current website, linked ticketing and official social pages, and dated notices. A saved website can be a directory; a directory alone cannot establish a change. Record the direct source URL and the exact claim supporting **each field**. Search snippets, copyright years, absence of a page, and inaccessible websites do not prove closure or a missing field. Conflicting official claims require `needs_review`; do not choose one silently. For `confirmed` and `change`, write a field-specific audit note naming the value or claim found at the cited URL. Generic "organizer page supports update" notes are insufficient. For each proposed field, make the old value, new value, and reason easy to compare in submission notes.

Eligible edit fields: `name`, `abbreviation`, `address`, `city`, `state`, `zip`, `latitude`, `longitude`, `placeId`, `description`, `email`, `phone`, `website`, `tickets`, `lostAndFound`, `facebook`, `instagram`, `x`, `youtube`, `attendance`, `established`, `discontinued`. Submit only changed fields with direct evidence. Verify any new URL belongs to this exact festival. Location changes require the organizer's move notice and the complete venue address; include coordinates only when independently verified, with both latitude and longitude. Do not infer an Apple Place ID. `discontinued=true` requires an explicit organizer closure or no-return announcement. A quiet website, past event date, or closed season does not establish discontinuation; `discontinued=false` requires explicit current or future operation. Attendance/established must have an attributable source and matching definition/year. Description changes must be concise, factual paraphrases of the organizer's current description.

Festival seasons, opening days, hours, timezone and ticket URL for a **season** belong to the schedule pass. Never put legacy `dateBegin`, `dateEnd`, `timeBegin`, or `timeEnd` in `proposedChanges`; the helper rejects them. Listing-level `tickets` is allowed. Asset/logo/map changes and new festival creation require separate workflows; flag them for human review without altering or downloading assets. Do not clear a field merely because a source is silent. Clear a value only when an authoritative notice establishes that it is invalid and no replacement exists; explain why. For a stale ticket URL, follow the organizer's current Buy Tickets link first. Prefer its stable ticket hub or current official destination over clearing the listing. An old year in the saved URL, an expired sale, or no announced future-season sale alone does not justify `tickets: null`. If the organizer still offers tickets but the durable destination is unclear, use `needs_review` and omit that field from the proposal.

For an outdated annual description, prefer season-neutral wording and put the
current-year evidence in the submission notes. This avoids a new listing edit
solely because the organizer advances its story each season. Do not submit a
description rewrite that merely paraphrases accurate existing copy; identify
the material error, stale claim, or misleading detail it corrects.

## Proposal and check

When the same researched festival also has a supported schedule change, add
the full `scheduleProposal` to this `/api/festival-edits` request so the user
reviews one submission. The overall monitoring prompt defines that shape.

Stage `POST /api/festival-edits` with JSON `{ "festivalId": ID, "proposedChanges": { ... }, "submissionNotes": "Field: old → new; organizer evidence URL and short claim; retrieval time; conflicts/gaps." }`. The existing edit review UI shows these notes. Keep them within 2,000 characters and include source URLs. Stage via `node api/scripts/renfo-monitor.js stage RUN_ID '/api/festival-edits' FILE`, then send the returned durable request key. The helper validates the body and uses the key as a server-side idempotent edit ID. Retry uncertain results with that same key; never stage another payload to work around a timeout.

Record one `scope=details` monitoring check per researched festival, using `/api/v1/monitoring/checks`. Set `outcome=submitted` and `editSubmissionId` to the returned edit UUID when an edit was submitted; use `submissionId=null`. For no changes use `unchanged`; for unresolved identity/claim conflicts use `needs_review`; for inaccessible authoritative sources use `unavailable`; for failures use `error`. Include a stable fingerprint of festival ID, changed field names/values, and authoritative URLs, without retrieval time, request key, or submission UUID. Preserve all previous fingerprints. For submitted/unchanged records, choose a next check in 14–30 days for stable listings or sooner for imminent changes; use 1–3 days for unresolved/unavailable sources, never more often than hourly. The saved check advances **only** the detail queue.

Report selected/searched counts, proposed field changes and edit IDs, unchanged findings, unresolved review items, errors, retryable operations, and next checks. Published changes must remain zero. If more than one field lacks evidence, propose only the supported fields and identify the rest for review.
