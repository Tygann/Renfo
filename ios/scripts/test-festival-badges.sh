#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-badge-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Networking/APIClient.swift" \
  "$app_root/Renfo/Networking/APIError.swift" \
  "$app_root/Renfo/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Models/EarnedFestivalBadge.swift" \
  "$app_root/Renfo/Models/FestivalBadgeStore.swift" \
  "$app_root/Renfo/Services/FestivalBadgeService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/FestivalBadgeContractTests.swift" \
  -o "$task_tmp/festival-badge-tests"
"$task_tmp/festival-badge-tests"
