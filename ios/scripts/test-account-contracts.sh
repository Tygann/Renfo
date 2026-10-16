#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-account-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Features/Account/UserData.swift" \
  "$app_root/Renfo/Features/Account/ProfileService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/AccountContractTests.swift" \
  -o "$task_tmp/account-contract-tests"
"$task_tmp/account-contract-tests"
# Use auth fixtures only in this isolated harness; compile the actual store logic.
# Supabase SDK types are replaced by the minimal Session/AuthService test fixtures.
sed '/^import Supabase$/d' "$app_root/Renfo/Features/Account/SessionStore.swift" > "$task_tmp/SessionStore.swift"
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Features/Account/UserData.swift" \
  "$app_root/Renfo/Features/Account/ProfileService.swift" \
  "$task_tmp/SessionStore.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/SessionStoreAuthStub.swift" \
  "$app_root/Tests/SessionStoreRaceTests.swift" \
  -o "$task_tmp/session-race-tests"
"$task_tmp/session-race-tests"
