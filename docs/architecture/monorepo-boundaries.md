# Monorepo Boundaries

This document is the high-level responsibility map for the Renfo monorepo.

## Ownership

- `api/`
  - backend contracts
  - worker routes
  - business rules
  - data access and migrations
  - backend operational scripts
- `web/`
  - browser UI
  - client-side session handling
  - service worker behavior
  - web tests
  - static deploy config
- `ios/`
  - native app UI
  - native services/managers
  - Xcode project config

## Decision rules

- If behavior must stay consistent across `web/` and `ios/`, prefer centralizing the rule in `api/`.
- If a file only exists to call `/api/*`, it belongs in a client app.
- If a file defines schema, moderation rules, approval behavior, or publish behavior, it belongs in `api/`.
- If a task changes a public response shape, update the contract in `api/` and then update the clients.

## Anti-patterns

- backend scripts living in `web/`
- migrations living in `web/` or `ios/`
- client-side duplication of backend validation rules
- root-level files that really belong to a single app
