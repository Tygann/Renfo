#!/bin/bash
set -euo pipefail
# Only the five existing explicit private capture workflows may read a run-bound lease.
case "${CI_WORKFLOW:-}" in
  'Marketing Matrix iPhone Light (Private)'|'Marketing Matrix iPhone Dark (Private)'|'Marketing Matrix iPad (Private)'|'Marketing Matrix Duo Folded (Private)'|'Marketing Matrix Duo Unfolded (Private)') ;;
  *) exit 0 ;;
esac
[[ "${CI_XCODE_CLOUD:-}" == TRUE && "${CI_BRANCH:-}" == arc/renfo-marketing-capture &&
   "${CI_START_CONDITION:-}" == manual && "${CI_XCODE_SCHEME:-}" == Renfo &&
   "${RENFO_CAPTURE_MARKETING:-}" == 1 && "${CI_XCODEBUILD_ACTION:-}" == test-without-building &&
   "${CI_XCODEBUILD_EXIT_CODE:-}" == 0 ]] || exit 0
exec /usr/bin/python3 "$(cd "$(dirname "$0")" && pwd)/renfo_studio_post_test.py"
