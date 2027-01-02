#!/usr/bin/env bash
set -euo pipefail
# Run only against the explicit disposable simulator selected by the test job.
udid="${1:?Pass a synthetic test simulator UDID}"
xcrun simctl boot "$udid" 2>/dev/null || true
xcrun simctl bootstatus "$udid" -b
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
python3 - "$dir/guild-photo-fixture.png" <<'PYTHON'
import pathlib, struct, sys, zlib
# A distinct, deterministic, opaque synthetic red 96×96 image, with no
# EXIF, location or other metadata. This is the only scene test asset.
side = 96
def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
rows = (b"\0" + bytes((240, 32, 48)) * side) * side
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
pathlib.Path(sys.argv[1]).write_bytes(png)
PYTHON
xcrun simctl addmedia "$udid" "$dir/guild-photo-fixture.png"
