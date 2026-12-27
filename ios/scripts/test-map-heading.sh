#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-heading-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Location/MapHeadingReading.swift" \
  "$app_root/Tests/MapHeadingReadingTests.swift" \
  -o "$task_tmp/map-heading-tests"
"$task_tmp/map-heading-tests"
