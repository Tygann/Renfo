# Renfo iOS App Target

## Scope

- This subtree contains the main iOS app target.

## Rules

- Keep views thin and move durable behavior into `Services/`, `Managers/`, `Stores/`, or `Networking/`.
- Treat `api/` as the source of truth for backend contracts.
- Avoid using `Archive/` or `Testing/` files as places for new production code unless the task explicitly says to revive or clean them up.
- Be careful with changes that require `project.pbxproj` updates.

## Validation

- After non-trivial changes, verify festival loading, detail loading, images, weather, map behavior, and auth.
