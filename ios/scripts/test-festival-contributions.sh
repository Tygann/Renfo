#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-submissions-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Networking/APIClient.swift" \
  "$app_root/Renfo/Networking/APIError.swift" \
  "$app_root/Renfo/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Models/ReviewQueue.swift" \
  "$app_root/Renfo/Models/SubmissionComparison.swift" \
  "$app_root/Renfo/Models/FestivalSubmission.swift" \
  "$app_root/Renfo/Services/MySubmissionsService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/SubmissionContractFixtures.swift" \
  "$app_root/Renfo/Models/FestivalScheduleProposal.swift" \
  "$app_root/Renfo/Models/FestivalSchedule.swift" \
  "$app_root/Renfo/Services/FestivalSubmissionService.swift" \
  "$app_root/Renfo/Services/FestivalContributionService.swift" \
  "$app_root/Renfo/Models/FestivalContributionStore.swift" \
  "$app_root/Tests/FestivalContributionContractTests.swift" \
  -o "$task_tmp/festival-contribution-tests"
"$task_tmp/festival-contribution-tests" "$task_tmp/create.json"
node --input-type=module - "$app_root/../api/lib/festival-submissions.js" "$task_tmp/create.json" <<'JS'
import { readFileSync } from 'node:fs';
const { sanitizeProposedFestivalForCreate, sanitizeProposedChanges } = await import(process.argv[2]);
const body = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const result = sanitizeProposedFestivalForCreate(body.proposedFestival);
if (result.error || result.value.latitude !== 30.1 || result.value.longitude !== -97.2 || result.value.dateBegin !== '2026-10-10' || result.value.timeBegin !== '09:00:00') throw new Error(result.error || 'Lost create fields');
if (sanitizeProposedChanges({}, { allowEmpty: true }).error) throw new Error('Asset-only edit rejected');
console.log('PASS: API normalizer accepts native creation payload and asset-only edits');
JS
