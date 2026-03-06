# Supabase Migrations

Run these files in order:

1. `20260305_001_public_festivals_feed.sql`
2. `20260305_002_festival_editing_security_hardening.sql`
3. `20260306_003_festival_create_submissions.sql`

Both migrations are written to be idempotent (`if exists` / `if not exists`) for safer re-runs.
