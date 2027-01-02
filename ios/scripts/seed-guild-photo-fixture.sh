#!/usr/bin/env bash
set -euo pipefail
# Run only against the explicit disposable simulator selected by the test job.
udid="${1:?Pass a synthetic test simulator UDID}"
xcrun simctl boot "$udid" 2>/dev/null || true
xcrun simctl bootstatus "$udid" -b
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
python3 - "$dir/guild-photo-fixture.png" <<'PYTHON'
import base64, pathlib, sys
pathlib.Path(sys.argv[1]).write_bytes(base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGPcIqfBgA0wYRUdtBIAyPABCi7ZGdUAAAAASUVORK5CYII="))
PYTHON
xcrun simctl addmedia "$udid" "$dir/guild-photo-fixture.png"
