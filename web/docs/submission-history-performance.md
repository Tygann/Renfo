# Submission history profiling

Run from the monorepo root: `npm run test:profile --workspace web`. The separate Chromium configuration runs one worker with precise heap reporting; avoid simultaneous builds or browser suites when comparing timings. Results print to stdout and attach as JSON to Playwright's ignored test results. No generated report is committed.

The fixture exercises the real UI with 100, 500 and 2,000 metadata submissions, a quarter pending. It models 100-row API pages, status filtering and empty schedule/create streams. Network latency, SDKs and authentication are stubbed. Timings cover activation through the expected visible card count plus two animation frames. DOM nodes include hidden cards. Heap samples are approximate, depend on garbage collection and are not peak memory measurements.

## Local observation, September 30, 2026

| History | My initial load | My pending filter | Review pending load | Review All | Review pending again | All-review DOM nodes |
| ------- | --------------- | ----------------- | ------------------- | ---------- | -------------------- | -------------------- |
| 100     | 72 ms           | 6 ms              | 70 ms               | 49 ms      | 39 ms                | 4,125                |
| 500     | 309 ms          | 19 ms             | 151 ms              | 181 ms     | 82 ms                | 20,625               |
| 2,000   | 903 ms          | 176 ms            | 494 ms              | 1,477 ms   | 416 ms               | 82,500               |

The table records one illustrative Windows Chromium run, not latency budgets or production/mobile benchmarks. A second isolated run measured the 2,000-item My load at 955 ms and Review All at 772 ms, demonstrating substantial timing variability. Request totals across initial pending-count prefetch, My Submissions and Review were 11, 20 and 54. Pagination deliberately fetches an empty terminal page for exact multiples of the page size. Status changes issue no new reads, and Select all checks every pending card, including cards below the viewport. Existing application-flow tests cover note preservation and stale review protection.

The largest fixture demonstrates a substantial DOM and render cost. A DocumentFragment batching experiment did not establish a consistent benefit and was removed. The controller extraction is a maintainability change; no speedup is claimed.

Before further optimization, repeat on representative hardware with actual mixed metadata/schedule histories and collect multiple samples. Investigate a server-provided pending count and paginated history contract in `api/` only if real request costs justify it. Consider incremental rendering or virtualization only after preserving total status counts, offscreen Select all, note drafts, disclosure/preview state, focus and keyboard order. Do not silently truncate histories or equate fixture request counts with production traffic.

## Pending-count endpoint decision

Settings already coalesces in-flight pending reads, caches counts for 60 seconds, and accepts a fresh count from a full Review refresh. The September 30 follow-up makes that cache account-scoped and prevents older pending reads from overwriting a newer queue snapshot. Metadata pagination now detects responses that stop adding identifiers rather than polling indefinitely; overlapping pages with new identifiers remain valid.

A new count endpoint remains deferred: production traffic, pending queue distributions and real-device latency are unavailable in this workspace. Collect Settings-only request count/bytes and latency separately from opening Review, including mixed proposal types. If that cost is material for representative queues, add one authenticated reviewer-only aggregate in `api/`, with no submission details, no shared caching, tests for all three proposal types and deployment compatibility for the existing web/iOS contracts. Do not infer production demand from the synthetic 2,000-item history alone.
