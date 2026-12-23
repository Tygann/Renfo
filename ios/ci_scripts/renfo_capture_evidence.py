"""Verify and export screenshots from an exact, completed Renfo XCUITest action."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile

from renfo_capture_bridge import DEVICE_PREFIX, PROFILES, RUNTIME, SCENES, validate_png, xcrun

def export(profile,result,out,appearance,base_sha,fixture_sha,udid=None,cloud_run_id=None,destination_model=None):
    p=PROFILES[profile]
    if not re.fullmatch(r"[0-9a-f]{40}",base_sha) or not re.fullmatch(r"[0-9a-f]{64}",fixture_sha):
        raise ValueError("Expected pinned app source and fixture hashes")
    if out.exists() or out.is_symlink(): raise ValueError("Evidence export requires a fresh output directory")
    if cloud_run_id and not re.fullmatch(r"[A-Za-z0-9-]{1,128}",cloud_run_id):
        raise ValueError("Expected verified Apple build action identity")
    s=json.loads(xcrun("xcresulttool","get","test-results","summary","--path",result,"--format","json"))
    if s.get("passedTests")!=1 or s.get("failedTests")!=0 or len(s.get("devicesAndConfigurations",[]))!=1:
        raise ValueError("Expected one passing test on one device")
    device=s["devicesAndConfigurations"][0]["device"]
    if device["osVersion"]!="27.3":
        raise ValueError("Expected iOS 27.3")
    if cloud_run_id:
        # Export only after the operator fetches the action from authenticated Apple tooling.
        allowed={p["device"]} if profile!="ipad" else {p["device"],p["device"]+" (12GB)",p["device"]+" (16GB)"}
        reported=device["modelName"]
        if destination_model is not None:
            # Apple may report generic iPhone for Duo. The post-test host provides
            # exact selected model and UUID, and attachments must match that UUID.
            if (destination_model not in allowed or not udid or
                device.get("deviceId","").lower()!=udid.lower() or
                (s.get("result"),s.get("skippedTests"),device.get("architecture"),device.get("platform"))!=("Passed",0,"arm64","iOS Simulator")):
                raise ValueError("Apple test-host destination did not match result")
            if profile.startswith("duo-") and reported=="iPhone":
                reported=p["device"]
        if reported not in allowed or (udid is not None and device.get("deviceId","").lower()!=udid.lower()):
            raise ValueError("Cloud evidence does not report the exact requested hardware")
        if device.get("osBuildNumber")!="24C64":
            raise ValueError("Cloud evidence does not report the pinned runtime build")
        type_id=None
    else:
        inventory=json.loads(xcrun("simctl","list","devices","--json"))["devices"]
        local=[v for v in inventory.get(RUNTIME,[]) if v["udid"]==udid==device["deviceId"]]
        if len(local)!=1 or local[0]["deviceTypeIdentifier"] not in {DEVICE_PREFIX+t for t in p["types"]}:
            raise ValueError("Local simulator identity does not match")
        type_id=local[0]["deviceTypeIdentifier"]
    with tempfile.TemporaryDirectory() as d:
        attachments=Path(d)/"attachments"
        xcrun("xcresulttool","export","attachments","--path",result,"--output-path",attachments)
        captures={}
        rows=json.loads((attachments/"manifest.json").read_text())
        if destination_model is not None:
            rows=[row for row in rows if row.get("testIdentifier")=="RenfoUITests/testPrivateMarketingCapture()"]
            if len(rows)!=1: raise ValueError("Expected exact private Renfo XCTest")
        seen_names=set()
        for test in rows:
            if not test.get("testIdentifier","").endswith("testPrivateMarketingCapture()"): continue
            for obj in test["attachments"]:
                m=re.match(r"^renfo-marketing-(explore|list|details|sort|cards)(?:_|\.)",obj.get("suggestedHumanReadableName",""))
                if not m or obj.get("isAssociatedWithFailure"): continue
                if destination_model is not None and (obj.get("deviceId")!=device["deviceId"] or obj.get("isAssociatedWithFailure") is not False):
                    raise ValueError("Screenshot attachment does not match the verified Apple device")
                if obj["exportedFileName"] in seen_names: raise ValueError("Duplicate screenshot attachment")
                seen_names.add(obj["exportedFileName"])
                scene=m[1]
                if scene not in p["scenes"] or scene in captures: raise ValueError("Unexpected or duplicate scene")
                path=attachments/obj["exportedFileName"]
                if path.name!=obj["exportedFileName"] or path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=40*1024*1024: raise ValueError("Unsafe attachment path")
                data=path.read_bytes()
                validate_png(data,p["size"]); captures[scene]=data
        if set(captures)!=set(p["scenes"]): raise ValueError("Missing required native screenshot")
        dest=out/appearance; dest.mkdir(parents=True)
        files={}
        for scene,data in captures.items():
            filename=scene+".png"; (dest/filename).write_bytes(data)
            files[f"{appearance}/{filename}"]=dict(sha256=hashlib.sha256(data).hexdigest(),bytes=len(data))
        src=dict(kind="xcode-cloud-native" if cloud_run_id else "mac-native",result="passed",evidence=result.name)
        if cloud_run_id: src["runID"]=cloud_run_id
        meta=dict(schemaVersion=1,app="Renfo",dimensions=p["size"],width=p["size"][0],height=p["size"][1],
                  source=src,fixtureSHA256=fixture_sha,files=files,
                  build=dict(baseSHA=base_sha,device=p["device"],reportedModel=device["modelName"],
                             profile=profile,simulatorDeviceType=type_id,orientation=p["orientation"],
                             posture=p["posture"],display=p["display"],osVersion=device["osVersion"],
                             osBuild=device["osBuildNumber"],configuration="Debug"))
        (out/"capture.json").write_text(json.dumps(meta,indent=2)+"\n")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("profile",choices=PROFILES)
    p.add_argument("result",type=Path); p.add_argument("out",type=Path)
    p.add_argument("--appearance",choices=("dark","light"),default="dark")
    p.add_argument("--base-sha",required=True);p.add_argument("--fixture-sha",required=True)
    g=p.add_mutually_exclusive_group(required=True)
    g.add_argument("--simulator-id");g.add_argument("--verified-apple-action")
    a=p.parse_args()
    export(a.profile,a.result,a.out,a.appearance,a.base_sha,a.fixture_sha,a.simulator_id,a.verified_apple_action)

if __name__=="__main__": main()
