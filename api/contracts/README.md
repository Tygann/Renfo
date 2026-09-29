# API Contracts

See [Festival schedules and moderation](festival-schedules.md) for the versioned
season/opening-date API, submission bodies, validation, and migration behavior.

This folder is the client-facing contract map for Renfo backend behavior.

## Public routes

- `GET /api/festivals`
  - public
  - primary read contract for `web/` and `ios/`
- `GET /api/weather`
  - public
  - weather proxy route

## Authenticated user routes

- `GET /api/festival-badges`
- `POST /api/festival-check-ins`
- `POST /api/festival-edits`
  - An existing festival edit may include `scheduleProposal` with the full
    season/opening aggregate. It remains one review submission and one decision.
- `GET /api/festival-edits`
- `POST /api/festival-creates`
- `GET /api/festival-creates`

Requirements:

- Supabase access token in `Authorization: Bearer <access_token>`
- request bodies use JSON

Festival edit POST accepts optional `Idempotency-Key: <UUID>`. A retry with the
same key and body returns the same submission; a changed body returns 409. The
bot requires this key. GET accepts optional `festivalId`, `status`, `limit` (up
to 100), and `offset` to inspect its own review history.

Festival check-ins are server-validated against the published festival feed,
festival dates, festival coordinates, and the configured geofence. The API stores
only the user, festival, attendance year, server check-in time, distance, and
validation method; exact user latitude/longitude is not persisted.

## Reviewer/admin routes

- `GET /api/admin/festival-edits?status=pending`
- `GET /api/admin/festival-creates?status=pending`
- `POST /api/admin/festival-edits/:submissionId/approve`
- `POST /api/admin/festival-edits/:submissionId/reject`
- `POST /api/admin/festival-creates/:submissionId/approve`
- `POST /api/admin/festival-creates/:submissionId/reject`

## Asset routes

- `POST /api/festival-edits/:submissionId/assets`
- `POST /api/festival-creates/:submissionId/assets`
- `GET /api/submission-assets/:submissionType/:submissionId/:assetType`

## Contract rules

- Change contract behavior in `api/` first.
- When a response shape or auth rule changes, update both clients and this document in the same task.
- Treat this folder as the stable summary layer; implementation still lives in `worker.js`, `lib/`, and migrations.
