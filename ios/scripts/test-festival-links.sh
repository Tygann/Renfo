#!/bin/bash
set -euo pipefail
app_root="$(cd "$(dirname "$0")/.." && pwd)"
task_tmp="$(mktemp -d "${TMPDIR:-/tmp}/renfo-links-tests.XXXXXX")"
trap 'rm -rf "$task_tmp"' EXIT
swiftc -parse-as-library "$app_root/Renfo/Core/Festivals/FestivalLink.swift" "$app_root/Tests/FestivalLinkTests.swift" -o "$task_tmp/links"
"$task_tmp/links"
python3 - "$app_root" <<'PY'
import json, plistlib, pathlib, sys
root = pathlib.Path(sys.argv[1])
aasa = json.loads((root.parent / 'web/.well-known/apple-app-site-association').read_text())
assert aasa['applinks']['details'][0]['appIDs'] == ['XKQ424HQ33.com.tyler.Renfo']
entitlements = plistlib.loads((root / 'Renfo/Renfo.entitlements').read_bytes())
assert set(entitlements['com.apple.developer.associated-domains']) == {'applinks:renfo.app', 'applinks:www.renfo.app'}
assert 'Content-Type: application/json' in (root.parent / 'web/_headers').read_text()
print('PASS: association app identity, domains and JSON hosting header')
PY
