# Renfo Monorepo

## Repo map

- `api/` contains backend code, worker routes, Supabase migrations, backend scripts, and backend tests.
- `web/` contains the browser client and web-only tooling.
- `ios/` contains the native iOS client.
- `.github/` contains repo-level CI for the monorepo.

## Monorepo assumptions

- This repo is a monorepo. Do not assume the repository root is the app root for any package.
- Treat `web/`, `api/`, and `ios/` as separate app roots with distinct tooling and runtime entrypoints.
- Before changing commands, paths, deploy settings, or local preview workflows, verify that they still point at the intended package directory rather than the monorepo root.

## Architecture boundaries

- Treat `api/` as the source of truth for backend logic, API contracts, moderation flows, data validation, and schema/migration history.
- Treat `web/` and `ios/` as API clients. Do not duplicate backend business rules there unless the client needs a display-only mirror.
- If you find backend/data-access code under `web/` or `ios/`, prefer moving or centralizing it in `api/` unless there is a concrete runtime reason not to.
- Keep platform-specific code idiomatic:
  - Swift/SwiftUI in `ios/`
  - browser/Node conventions in `web/`
  - Worker/backend conventions in `api/`

## Working rules

- Identify the target app/package before editing and stay scoped to it.
- Prefer the smallest safe change that improves boundaries without breaking working behavior.
- Preserve existing UI/UX unless the task explicitly asks for UI changes.
- Avoid stylistic churn and avoid duplication.
- If you move files, update imports, scripts, tests, documentation, and CI references in the same change.
- Use root-level files only for monorepo concerns such as shared documentation or CI.
- For browser preview or tunnel-related work, treat `web/` as the site root.
- The canonical local web preview command from the repo root is `npm run dev:web`.
- The expected local preview origin for `dev.renfo.app` is `http://127.0.0.1:4173` unless the repo docs are intentionally changed.

- When a change in any directory affects what iOS testers see or can test, follow the TestFlight notes workflow in `ios/AGENTS.md` and update `ios/TestFlight/WhatToTest.en-US.txt` in the same change.

## Commits

- Automatically commit completed changes that the user has confirmed and that logically belong together; do not wait for a separate request to commit.
- Use judgment to group changes into focused commits, run appropriate checks, and inspect the staged diff before committing. Report any remaining validation gaps.
- Stage only files belonging to the confirmed work. Leave unrelated or unconfirmed changes untouched.
- For routine authorized implementation, commit and push the scoped change without a separate publishing request. Use an up-to-date base and honor branch protection. A change to `main` can trigger the configured TestFlight build.
- When verification must run remotely, push a task branch and open a pull request. For iOS Settings work, use the hosted macOS smoke test and inspect its results. Run additional checks appropriate to the change. Follow required checks to completion. Once they pass and repository rules allow it, mark the PR ready, merge it, and verify the commit is on `main`. Resolve failures within scope or report the exact blocker and the branch or PR where work can resume.
- Honor requests to keep work local or stop at review. App Store submission and separate production deployments require their own authorization.
- When continuing work from another device or environment, verify the task’s handoff branch or pull request in GitHub. Check the working tree before switching and preserve existing edits. When task changes are published through an authorized route, record the branch or pull request, verification, and next step.
- Honor any explicit request to leave changes uncommitted.

## Safety

- Do not modify unrelated folders unless the task explicitly requires cross-app work.
- Do not modify `.gitignore` unless the task explicitly requires it.
- Do not commit secrets, keys, `.env` files, `.p8` files, `xcuserdata`, `.xcuserstate`, `.DS_Store`, `node_modules`, or generated output.
- Prefer keeping changes on the current branch unless explicitly asked to do branch or merge work.

## Communication

- Be concise and explicit.
- For non-trivial tasks, list:
  1. files inspected
  2. files planned to change
  3. risks or assumptions
- When you make code or documentation changes, report the commit hash and message in the final response if committed; otherwise include a suggested commit message.
- Call out scope creep before making unrelated edits.
