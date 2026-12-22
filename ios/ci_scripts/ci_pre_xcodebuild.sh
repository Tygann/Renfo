#!/bin/bash
# This hook never opts a release, ordinary test, or another branch into capture.
set -euo pipefail
# Each manual Apple workflow is pinned to exactly one scene profile and appearance.
case "${CI_WORKFLOW:-}" in
  'Marketing Matrix iPhone Light (Private)') expected_profile=iphone; expected_theme=light ;;
  'Marketing Matrix iPhone Dark (Private)') expected_profile=iphone; expected_theme=dark ;;
  'Marketing Matrix iPad (Private)') expected_profile=ipad; expected_theme=dark ;;
  'Marketing Matrix Duo Folded (Private)') expected_profile=duo-outer; expected_theme=dark ;;
  'Marketing Matrix Duo Unfolded (Private)') expected_profile=duo-inner; expected_theme=dark ;;
  *) exit 0 ;;
esac
fail() { printf 'Renfo capture refused: %s\n' "$1" >&2; exit 65; }
[[ "${CI:-}" == TRUE || "${CI:-}" == true ]] || fail 'not Apple CI'
[[ "${CI_BRANCH:-}" == arc/renfo-marketing-capture ]] || fail 'wrong branch'
[[ "${RENFO_CAPTURE_MARKETING:-}" == 1 ]] || fail 'missing explicit opt-in'
[[ "${RENFO_CAPTURE_PROFILE:-}" == "$expected_profile" &&
   "${RENFO_CAPTURE_THEME:-}" == "$expected_theme" ]] || fail 'workflow/profile/appearance mismatch'
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
case "${CI_XCODEBUILD_ACTION:-}" in
  build-for-testing)
    script_dir="$(cd "$here/../scripts/marketing-capture" && pwd -P)"
    /usr/bin/python3 "$script_dir/stage_fixture.py" "$script_dir/../../Renfo/Resources/Assets.xcassets"
    ;;
  test-without-building)
    [[ "${CI_TEST_DESTINATION_RUNTIME:-}" == 'iOS 27.3' ]] || fail 'wrong simulator runtime'
    [[ "${CI_TEST_DESTINATION_UDID:-}" =~ ^[0-9A-Fa-f-]{36}$ ]] || fail 'missing exact simulator UUID'
    case "$RENFO_CAPTURE_PROFILE:${CI_TEST_DESTINATION_DEVICE_TYPE:-}" in
      "iphone:iPhone 18 Pro"|"duo-inner:iPhone Duo"|"duo-outer:iPhone Duo"|\
      "ipad:iPad Pro 13-inch (M5)"|"ipad:iPad Pro 13-inch (M5) (12GB)"|"ipad:iPad Pro 13-inch (M5) (16GB)") ;;
      *) fail 'wrong simulator model' ;;
    esac
    # Xcode Cloud's separate test host has only the flattened ci_scripts tree.
    bridge="$here/renfo_capture_bridge.py"
    [[ -f "$bridge" && ! -L "$bridge" ]] || fail 'missing staged test-host bridge'
    # Only the selector values cross into the simulator's own XCTest runner container.
    logfile="$(mktemp "${TMPDIR:-/tmp}/renfo-native-framebuffer.XXXXXXXX")"
    /usr/bin/nohup /usr/bin/env -u RENFO_CAPTURE_FIXTURE_URL -u RENFO_CAPTURE_FIXTURE_SHA256 -u MARKETING_R2_ACCESS_KEY_ID -u MARKETING_R2_SECRET_ACCESS_KEY \
      /usr/bin/python3 "$bridge" "$RENFO_CAPTURE_PROFILE" \
      "$CI_TEST_DESTINATION_UDID" "$RENFO_CAPTURE_THEME" </dev/null >"$logfile" 2>&1 &
    ;;
  *) fail 'only test actions are allowed' ;;
esac
