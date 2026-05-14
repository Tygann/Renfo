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

These migrations are written to be idempotent (`if exists` / `if not exists`) for safer re-runs.
