#!/bin/bash
set -euo pipefail

# Use an explicitly selected simulator, normal signing, and the shared scheme.
# UI fixtures are compiled only for Debug simulator builds. No stored login needed.
simulator_id="${1:?Usage: ./ios/scripts/test-ui.sh SIMULATOR_UDID}"
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
exec xcodebuild test \
    -project "$repo_root/ios/Renfo.xcodeproj" \
    -scheme Renfo \
    -configuration Debug \
    -destination "platform=iOS Simulator,id=$simulator_id" \
    -only-testing:RenfoUITests \
    -parallel-testing-enabled NO
