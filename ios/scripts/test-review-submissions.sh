#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-submissions-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Features/Submissions/ReviewQueue.swift" \
  "$app_root/Renfo/Features/Submissions/SubmissionComparison.swift" \
  "$app_root/Renfo/Features/Submissions/FestivalSubmission.swift" \
  "$app_root/Renfo/Features/Submissions/PendingReviewCountStore.swift" \
  "$app_root/Renfo/Features/Submissions/MySubmissionsStore.swift" \
  "$app_root/Renfo/Features/Submissions/MySubmissionsService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/SubmissionContractFixtures.swift" \
  "$app_root/Tests/ReviewSubmissionContractTests.swift" \
  -o "$task_tmp/review-submissions-tests"
"$task_tmp/review-submissions-tests"
