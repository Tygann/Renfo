#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-schedule-submissions.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalSchedule.swift" \
  "$app_root/Renfo/Features/Contributions/FestivalScheduleProposal.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalScheduleRepository.swift" \
  "$app_root/Renfo/Features/Contributions/FestivalSubmissionService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/ScheduleSubmissionTests.swift" \
  -o "$task_tmp/schedule-submission-tests"
"$task_tmp/schedule-submission-tests" "$app_root/Tests/Fixtures/trf-2026-schedule.json" "$task_tmp/proposal.json"
# Verify the iOS-generated request against the actual backend normalizer.
node --input-type=module - "$app_root/../api/lib/festival-schedules.js" "$task_tmp/proposal.json" <<'JS'
import { readFileSync } from 'node:fs';
const { normalizeScheduleProposal } = await import(process.argv[2]);
const proposal = normalizeScheduleProposal(JSON.parse(readFileSync(process.argv[3], 'utf8')));
if (proposal.dates.length !== 17 || proposal.expectedVersion !== 7) throw new Error('Lost aggregate');
console.log('PASS: backend normalizer accepts the iOS-generated aggregate');
JS
