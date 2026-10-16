#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-widget-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Models/FestivalSchedule.swift" \
  "$app_root/Renfo/Models/FestivalLink.swift" \
  "$app_root/Renfo/Services/FestivalSchedulePresentation.swift" \
  "$app_root/Renfo/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Services/FestivalLogoSource.swift" \
  "$app_root/RenfoWidget/WidgetLogoStore.swift" \
  "$app_root/RenfoWidget/NextFestivalData.swift" \
  "$app_root/Tests/NextFestivalWidgetTests.swift" \
  -o "$task_tmp/next-festival-widget-tests"
TZ=Pacific/Auckland "$task_tmp/next-festival-widget-tests" "$app_root/Tests/Fixtures/trf-2026-schedule.json" "$@"
