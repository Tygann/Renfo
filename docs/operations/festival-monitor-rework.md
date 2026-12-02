# Festival Monitor rework

## Findings

The web Monitor groups existing-festival checks, discovery, and full audits under Tasks. The current Recent Runs section brings their results into view, but existing checks and discovery have shared a single result slot. Full audits already have their own details panel and recoverable history.

- Existing-festival checks use durable Worker jobs and recurring ticks. They check due configured sources and propose supported edits with evidence.
- Discovery checks configured directories and organizers, matches candidates against the catalog, and can propose verified new festivals. The saved unresolved leads are a seed for future discovery, separate from a discovery run's result.
- The Codex Cloud audit checks schedules and listing fields across a fixed catalog snapshot. Its journal preserves progress, field evidence, and gaps for resumption.

## Target workflow

- **Run Routine Monitor** starts two independently tracked jobs under one run: check existing festivals and find new festivals. Keep targeted single-task actions available. A retry or failure in one job leaves the other runnable.
- **Start or Resume Catalog Audit** stays explicit. Reuse known sources and observations to guide research, with fresh evidence for every finding marked verified.
- **Recent Runs** is a chronological view across all three workflows. Show a short outcome, date, and pending proposal count. Run Details holds evidence, verification gaps, discovery leads, and links to proposals.
- **Review Submissions** remains the human approval step. Directory leads and unverified fields stay visible as research work.
- **Scheduling** stays off until the combined routine has passed production validation. An hourly tick may continue work explicitly started by a reviewer.

## Delivery order

1. Persist discovery outcomes and expose them independently from existing-check progress.
2. Normalize check, discovery, and audit summaries into a chronological history with shared Run Details. Preserve the existing Codex journal and proposal IDs when adapting historical data.
3. Add the routine parent run and independently retryable child jobs. Make repeated starts idempotent and verify browser-close continuation, partial failure, retry, and proposal deduplication in production before enabling schedules.
4. Route meaningful source changes, ambiguous discovery matches, and evidence gaps to targeted research. Keep full sweeps for coverage audits.

## Rollout status

Discovery results now have their own saved records. Recent Runs sorts saved discoveries, catalog audits, and the latest existing-festival check together. A full history of existing checks and a common detail view remain part of the next stage. The combined action should follow durable discovery execution so a discovery failure can be retried without replaying the existing-festival check.

Manual discovery now records its execution state in the existing private R2 bucket. The Worker’s existing hourly trigger only recovers previously requested discovery work, including interrupted attempts and directory fetch failures, with up to three execution attempts. Opening Festival Monitor shows any outstanding discovery job alongside saved results.

Run Routine Monitor saves a parent dispatch record before running both tasks. The existing hourly Worker trigger can retry a failed dispatch, and saved child IDs connect the latest routine to its independent check and discovery activity. Recent Runs offers paginated completed check history and uses the Run Details screen for checks, discovery, and audits. Recurring scheduling remains off pending production validation. Targeted research handoff and broader historical routine rollups are follow-on work.
