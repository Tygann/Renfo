#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-emblem-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Features/Account/GuildEmblemModel.swift" \
  "$app_root/Tests/GuildEmblemContractTests.swift" \
  -o "$task_tmp/guild-emblem-tests"
"$task_tmp/guild-emblem-tests"
