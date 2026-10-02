#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-schedule-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Models/FestivalSchedule.swift" \
  "$app_root/Renfo/Models/FestivalScheduleProposal.swift" \
  "$app_root/Renfo/Services/FestivalSchedulePresentation.swift" \
  "$app_root/Tests/FestivalScheduleTests.swift" \
  -o "$task_tmp/festival-schedule-tests"
# Exercise a device timezone far from the festival without shifting calendar dates.
TZ=Pacific/Auckland "$task_tmp/festival-schedule-tests" "$app_root/Tests/Fixtures/trf-2026-schedule.json"
