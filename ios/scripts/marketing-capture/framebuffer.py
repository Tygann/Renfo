"""Native display bridge for the nominated, isolated Renfo XCTest runner."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

from evidence import DEVICE_PREFIX, PROFILES, RUNTIME, validate_png, xcrun

RUNNER = "com.tyler.RenfoUITests.xctrunner"
REQUEST = "renfo-native-capture.request"

def run(profile, udid):
    p=PROFILES[profile]
    if profile not in {"ipad","duo-inner"} or not re.fullmatch(r"[0-9A-Fa-f-]{36}",udid):
        raise ValueError("Expected exact landscape simulator UUID")
    inventory=json.loads(xcrun("simctl","list","devices","--json"))["devices"]
    devices=[row for row in inventory.get(RUNTIME,[]) if row["udid"]==udid]
    if len(devices)!=1 or devices[0]["deviceTypeIdentifier"] not in {DEVICE_PREFIX+v for v in p["types"]}:
        raise ValueError("Expected exact iOS 27.3 landscape device")
    deadline=time.monotonic()+480
    handled=set()
    while time.monotonic()<deadline:
        try:
            container=Path(xcrun("simctl","get_app_container",udid,RUNNER,"data").decode().strip()).resolve()
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
            time.sleep(.3); continue
        if udid.lower() not in [v.lower() for v in container.parts]:
            raise ValueError("Unexpected test runner container")
        temp=container/"tmp"; request=temp/REQUEST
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
    if not handled: raise TimeoutError("No Renfo native screenshot request received")

if __name__=="__main__": run(sys.argv[1],sys.argv[2])
