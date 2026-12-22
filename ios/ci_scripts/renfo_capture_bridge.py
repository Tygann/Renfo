"""Standalone Xcode Cloud test-host bridge for the exact Renfo XCTest runner.

Apple stages this file beside ci_pre_xcodebuild.sh on its separate test host.
Keep its entry point and native capture geometry free of checkout imports.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import struct
import sys
import tempfile
import time

SCENES=("explore","list","details","sort","cards")
MAGIC=b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
DEVICE_PREFIX="com.apple.CoreSimulator.SimDeviceType."
RUNTIME="com.apple.CoreSimulator.SimRuntime.iOS-27-3"
IPAD_TYPES=("iPad-Pro-13-inch-M5-12GB","iPad-Pro-13-inch-M5-16GB")
PROFILES={
    "iphone":dict(size=(1206,2622),device="iPhone 18 Pro",types=("iPhone-18-Pro",),posture=None,orientation="portrait",display=1,scenes=SCENES),
    "ipad":dict(size=(2752,2064),device="iPad Pro 13-inch (M5)",types=IPAD_TYPES,posture=None,orientation="landscape",display=1,scenes=SCENES),
    "duo-inner":dict(size=(2853,2007),device="iPhone Duo",types=("iPhone-Duo",),posture="open",orientation="landscape",display=3,scenes=("explore","details")),
    "duo-outer":dict(size=(1398,2034),device="iPhone Duo",types=("iPhone-Duo",),posture="closed",orientation="portrait",display=1,scenes=("list","sort","cards")),
}
def validate_png(data,size):
    if len(data)<24 or data[:16]!=MAGIC or struct.unpack_from(">II",data,16)!=size:
        raise ValueError("Expected original native screenshot PNG")

def xcrun(tool,*args):
    return subprocess.check_output(["xcrun",tool,*map(str,args)],timeout=60)

RUNNER = "com.tyler.RenfoUITests.xctrunner"
REQUEST = "renfo-native-capture.request"

CONFIG = "renfo-native-capture.config.json"
UUID = r"[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}"
LANDSCAPE = {"ipad", "duo-inner"}

def write_config(temp, profile, theme, now):
    """Write only validated selectors. Never read the parent environment here."""
    if profile not in PROFILES or theme not in {"dark", "light"}:
        raise ValueError("Unexpected capture selectors")
    destination = temp / CONFIG
    if destination.is_symlink() or destination.exists():
        raise ValueError("Capture config must not already exist in a fresh XCTest container")
    payload = {"profile": profile, "theme": theme, "writtenAtUnix": now}
    fd, name = tempfile.mkstemp(prefix=".renfo-capture-config-", dir=temp)
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(payload, f)
        os.replace(name, destination)
    finally:
        Path(name).unlink(missing_ok=True)

def run(profile, udid, cloud_theme=None):
    p=PROFILES[profile]
    if not re.fullmatch(UUID, udid) or (profile not in LANDSCAPE and cloud_theme is None):
        raise ValueError("Expected exact simulator UUID and supported profile")
    inventory=json.loads(xcrun("simctl","list","devices","--json"))["devices"]
    devices=[row for row in inventory.get(RUNTIME,[]) if row["udid"]==udid]
    if len(devices)!=1 or devices[0]["deviceTypeIdentifier"] not in {DEVICE_PREFIX+v for v in p["types"]}:
        raise ValueError("Expected exact iOS 27.3 device")
    deadline=time.monotonic()+480
    handled=set()
    written_on = None
    while time.monotonic()<deadline:
        try:
            container=Path(xcrun("simctl","get_app_container",udid,RUNNER,"data").decode().strip()).resolve()
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
            time.sleep(.3); continue
        if udid.lower() not in [v.lower() for v in container.parts]:
            raise ValueError("Unexpected test runner container")
        temp=container/"tmp"
        if temp.is_symlink() or not temp.is_dir():
            time.sleep(.15); continue
        if cloud_theme is not None and written_on != temp:
            write_config(temp, profile, cloud_theme, time.time())
            written_on = temp
            print("Verified private Renfo XCTest selector handoff", flush=True)
            if profile not in LANDSCAPE:
                return
        request=temp/REQUEST
        if request.is_symlink(): raise ValueError("Unexpected capture request symlink")
        if not request.is_file():
            time.sleep(.15); continue
        try: value=request.read_text().strip()
        except FileNotFoundError: continue
        m=re.fullmatch(r"([a-z]+) ([0-9A-F-]{36})",value)
        if not m or m[1] not in p["scenes"]: raise ValueError("Unexpected native capture request")
        scene,nonce=m.groups()
        if nonce in handled:
            time.sleep(.15); continue
        with tempfile.TemporaryDirectory(prefix="renfo-native-display-") as work:
            destination=Path(work)/"original.png"
            xcrun("simctl","io",udid,"screenshot","--type=png",f"--display={p['display']}","--mask=ignored",destination)
            data=destination.read_bytes(); validate_png(data,p["size"])
        target=temp/f"renfo-marketing-{nonce}.png"
        stage=target.with_suffix(".staging")
        fd=os.open(stage,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"wb") as f: f.write(data)
        os.replace(stage,target); handled.add(nonce)
        print(f"Native Renfo {profile} {scene} captured",flush=True)
    if not handled: raise TimeoutError("Renfo XCTest handoff did not return the native capture request")

if __name__=="__main__": run(*sys.argv[1:])
