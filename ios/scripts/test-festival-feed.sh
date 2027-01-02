#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-feed-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -swift-version 5 -parse-as-library \
  "$app_root/Renfo/Core/Networking/APIClient.swift" \
  "$app_root/Renfo/Core/Networking/APIError.swift" \
  "$app_root/Renfo/Core/Networking/RenfoAPIConfig.swift" \
  "$app_root/Renfo/Core/Persistence/FileStore.swift" \
  "$app_root/Renfo/Core/Festivals/Festival.swift" \
  "$app_root/Renfo/Core/Festivals/Tag.swift" \
  "$app_root/Renfo/Core/Festivals/CachedFestivalFeed.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalStore.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalRepository.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalSchedule.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalSchedulePresentation.swift" \
  "$app_root/Renfo/Core/Festivals/FestivalScheduleRepository.swift" \
  "$app_root/Renfo/Core/Images/FestivalLogoSource.swift" \
  "$app_root/Renfo/Features/Contributions/FestivalAssetService.swift" \
  "$app_root/Renfo/Features/Contributions/FestivalPlaceResolver.swift" \
  "$app_root/Renfo/Features/FestivalDetail/WeatherForecast.swift" \
  "$app_root/Renfo/Features/FestivalDetail/FestivalWeatherService.swift" \
  "$app_root/Tests/AccountStubProtocol.swift" \
  "$app_root/Tests/FestivalFeedContractTests.swift" \
  -o "$task_tmp/festival-feed-tests"
"$task_tmp/festival-feed-tests"
