#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-badge-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Features/Badges/EarnedFestivalBadge.swift" \
  "$app_root/Renfo/Features/Badges/FestivalBadgeStore.swift" \
  "$app_root/Renfo/Features/Badges/FestivalBadgeService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/FestivalBadgeContractTests.swift" \
  -o "$task_tmp/festival-badge-tests"
"$task_tmp/festival-badge-tests"
