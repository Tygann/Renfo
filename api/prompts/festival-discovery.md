# Missing festival discovery

Research organizer and venue sources within the regions and event types Renfo
covers. Venue calendars, ticket listings, and directories can provide leads.
Before proposing, verify the festival name, street address, city, state, ZIP,
and organizer evidence for the event. If those facts cannot be confirmed, flag
the candidate for follow-up and leave it out of the submission queue.

Compare the live catalog and prior new-festival proposals. Search for alternate
names, shared venues, relocated or returning events, and listings under the
organizer's name. Resolve possible duplicates before proposing. The helper
also rejects exact normalized catalog and proposal matches.

Use `status` first. Resolve any saved request with its original key before
staging a new proposal. If another monitoring run is open, report it and leave
it intact. For discovery, start `begin-discovery` once and keep the same run ID.

For each verified candidate, save JSON outside the repository with
`proposedFestival`, `sourceUrl` (a direct organizer HTTPS page), and
`organizerClaim` (the specific facts the organizer confirms). If the organizer
has published a schedule, include `scheduleProposal` with `season`, `dates`,
`evidence`, and optional `submissionNotes`. Omit festival and season IDs and
the expected version. Leave legacy date and time fields out of
`proposedFestival` when including a structured schedule. Record only supported
opening days and hours. Use
`stage-discovery RUN_ID FILE`, then `send RUN_ID REQUEST_KEY`. Close the discovery
run with `end RUN_ID` after processing all candidates. Report proposed IDs,
possible duplicates, evidence gaps, and any unresolved errors. All proposals
require human review before publication.
