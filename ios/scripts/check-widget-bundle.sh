#!/bin/bash
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo "Usage: $0 /path/to/Renfo.app" >&2
  exit 2
fi
python3 - "$1" <<'PY'
import plistlib
import sys
from pathlib import Path

app = Path(sys.argv[1])
extension = app / 'PlugIns' / 'RenfoWidgetExtension.appex'
def require(condition, message):
    if not condition:
        raise SystemExit('FAIL: ' + message)
    print('PASS: ' + message)

def plist(path):
    with path.open('rb') as source:
        return plistlib.load(source)

require(extension.is_dir(), 'Run/build app embeds RenfoWidgetExtension.appex')
parent = plist(app / 'Info.plist')
widget = plist(extension / 'Info.plist')
require(widget.get('NSExtension', {}).get('NSExtensionPointIdentifier') == 'com.apple.widgetkit-extension', 'Embedded extension declares WidgetKit')
require(widget.get('CFBundleIdentifier') == parent['CFBundleIdentifier'] + '.RenfoWidget', 'Widget bundle identifier belongs to the containing app')
for key in ('CFBundleVersion', 'CFBundleShortVersionString'):
    require(widget.get(key) == parent.get(key) and widget.get(key), key + ' matches the containing app')
require((extension / widget['CFBundleExecutable']).is_file(), 'Embedded widget executable exists')
require((extension / 'Metadata.appintents' / 'extract.actionsdata').is_file(), 'Embedded widget includes generated App Intents metadata')
PY
