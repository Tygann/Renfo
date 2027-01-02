# Supabase Migrations

Run these files in order:

1. `20260305_001_public_festivals_feed.sql`
2. `20260305_002_festival_editing_security_hardening.sql`
3. `20260306_003_festival_create_submissions.sql`
4. `20260306_004_festival_create_required_fields_update.sql`
5. `20260309_005_fix_festivals_id_sequence.sql`
6. `20260309_006_festival_revision_log_create_submission_support.sql`
7. `20260310_007_transactional_festival_review_workflows.sql`
8. `20260310_008_edit_submission_clearing_support.sql`
9. `20260310_009_festival_asset_key_support.sql`
10. `20260310_010_submission_asset_upload_support.sql`
11. `20260311_011_edit_submission_asset_only_support.sql`
12. `20260316_012_edit_submission_coordinate_support.sql`
13. `20260317_013_stable_festival_slug_support.sql`
14. `20260319_014_remove_festival_state_name_column.sql`
15. `20260319_015_align_festival_slug_authority.sql`
16. `20260514_016_festival_checkins.sql`
17. `20260926_017_festival_schedule_foundation.sql`
18. `20260926_018_festival_schedule_review.sql`
19. `20260926_019_festival_schedule_feed.sql`
20. `20260926_020_distinct_tbd_seasons.sql`
21. `20260926_021_festival_monitoring.sql`
22. `20260927_022_schedule_icons.sql`
23. `20260928_023_detail_monitoring_scope.sql`
24. `20260928_024_unified_festival_edit_review.sql`
25. `20260928_025_unified_monitoring_reference.sql`

Migrations 017–020 are transactional, **one-time** migrations; do not re-run them
after success. They were applied to production through Supabase MCP on
2026-09-26. Earlier migrations were not present in the live Supabase migration
history at inspection time even though their objects existed. Do not blindly
run the entire directory or `supabase db push` against production: reconcile
that baseline/history first. Preserve applied migration files; use a new file
for subsequent changes.

Migration 023 separates listing-detail checks from schedule checks and must be
applied before deploying the Worker routes that query monitoring `scope`.
Migrations 024 and 025 must be applied in that order before deploying the
unified edit and monitoring routes. They preserve existing standalone schedule
submissions and add one review decision for new edits containing a schedule.

See [the schedule contract and recovery procedure](../../contracts/festival-schedules.md).

## Private Friends, People and Parties

The social migrations are additive and historical migration files must not be
edited or reapplied. Reconcile the live ledger and actual objects first (the
original Friends and Meetup migrations may be recorded together), then apply
only missing files in order:

- `20261227071114_private_friends.sql`
- `20261227072458_private_meetup_sharing.sql`
- `20261227224728_private_people_sharing.sql`
- `20261227225348_private_people_nearby.sql`
- `20261228181102_general_social_availability.sql`

The final migration removes former pilot-account enrollment/expiry from ordinary
authenticated feature access; it does not remove consent, relationship,
invitation or short-lived location/nearby constraints. Verify grants and the
migration transaction on disposable data first. Deploy the matching Worker only
after the schema commit and role checks; on emergency disablement keep the
matching cleanup scheduler running and avoid destructive down-migrations.

The optional username discovery migration
`20261228191254_private_friend_discoverability.sql` follows the general social
availability migration. It adds default-off discoverability without enrolling
existing accounts and preserves exact lookup and relationship/privacy gates.
Apply only once after the earlier ledger is reconciled and before enabling
the matching Worker search routes; older clients can continue exact lookup.

## Private attendance and Guild Event coordination

After reconciling and applying the existing Guild and account-deletion
migrations, apply only these two additive migrations in this order:

- `20270102040800_private_festival_attendance.sql`
- `20270102041600_guild_event_coordination.sql`

Attendance is private by default and shared only with current accepted friends
when explicitly selected. Existing Guild RSVP records receive a false sharing
flag, not an opt-in. Apply and verify the database schema and role grants before
deploying the matching Worker; old clients retain the existing Guild Events
contract and do not need to supply meeting-point or RSVP-sharing fields. Do not
rerun prior migrations or drop data to roll back; a former Worker version can
operate with the additive schema. The hourly private cleanup marker retains all
existing jobs and includes attendance.

## Personal Friend links and Party rendezvous

The additive `20270102043540_private_friend_links.sql` migration follows the
Attendance and Guild Event coordination migrations. Apply it before the
Party rendezvous migration. It adds private hashed friend-link records,
bounded issuance replay protection, and expiry-only cleanup in the existing
hourly job. Verify service-only grants and synthetic token revocation and
request receipts before live schema/Worker rollout.

`20270102043819_private_party_coordination.sql` adds only a stationary
owner-selected rendezvous, per-member self-reported arrival, and private
revision guards to expiring Parties. Existing location/nearby columns,
permissions, invite rules and hourly cleanup remain intact.
