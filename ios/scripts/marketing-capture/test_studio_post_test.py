"""Offline tests for the exact test-host native exporter boundary."""
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import struct
import shutil
import unittest
from unittest.mock import patch
import zipfile
from datetime import datetime, timezone, timedelta
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"ci_scripts"))
import renfo_studio_post_test as p

RUN="11111111-1111-1111-1111-111111111111"
REQUEST="22222222-2222-2222-2222-222222222222"
ACTION="33333333-3333-3333-3333-333333333333"
PRODUCT="44444444-4444-4444-4444-444444444444"
WORKFLOW="55555555-5555-5555-5555-555555555555"
SHA="a"*40
FIXTURE="b"*64
NOW=datetime(2026,1,1,tzinfo=timezone.utc)
def env(role="ipad",theme="dark"):
    return dict(CI="TRUE",CI_XCODE_CLOUD="TRUE",CI_START_CONDITION="manual",
                CI_BRANCH="arc/renfo-marketing-capture",CI_XCODE_SCHEME="Renfo",
                CI_XCODEBUILD_ACTION="test-without-building",CI_XCODEBUILD_EXIT_CODE="0",
                RENFO_CAPTURE_MARKETING="1",RENFO_CAPTURE_PROFILE=role,RENFO_CAPTURE_THEME=theme,
                CI_WORKFLOW=p.WORKFLOWS[role,theme],CI_TEST_DESTINATION_DEVICE_TYPE=p.PROFILES[role]["device"],
                CI_TEST_DESTINATION_RUNTIME="iOS 27.3",CI_TEST_DESTINATION_UDID=RUN,
                CI_BUILD_ID=RUN,CI_PRODUCT_ID=PRODUCT,CI_WORKFLOW_ID=WORKFLOW,CI_COMMIT=SHA,
                CI_BUILD_NUMBER="1",RENFO_CAPTURE_FIXTURE_SHA256=FIXTURE)
def lease():
    stamp=NOW.strftime("%Y%m%dT%H%M%SZ")
    path=f"/{p.BUCKET}/studio/captures/{REQUEST}/apple-native/{RUN}.zip"
    identity=dict(schemaVersion=1,app="renfo",requestId=REQUEST,runId=RUN,actionId=ACTION,
                  productId=PRODUCT,workflowId=WORKFLOW,sourceCommit=SHA,role="ipad",appearance="dark",
                  buildNumber=1,fixtureSha256=FIXTURE,macOSBuild="26C91")
    query=f"X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential={'a'*32}/20260101/auto/s3/aws4_request&X-Amz-Date={stamp}&X-Amz-Expires=7200&X-Amz-SignedHeaders=content-type;host;if-none-match&X-Amz-Signature={'b'*64}"
    return dict(schemaVersion=1,identity=identity,objectPath=path,uploadUrl=f"https://{p.HOST}{path}?{query}",
                headers=p.HEADERS,expiresAt=(NOW+timedelta(hours=2)).isoformat())
class NativeTests(unittest.TestCase):
    def test_five_profiles_and_non_capture_no_read(self):
        for role,theme in p.WORKFLOWS:
            self.assertEqual(p.profile(env(role,theme)),(role,theme))
        for key,value in (("CI_BRANCH","main"),("CI_START_CONDITION","push"),("CI_WORKFLOW","Release"),
                          ("CI_XCODE_SCHEME","Other"),("CI_XCODEBUILD_ACTION","archive"),("CI_XCODEBUILD_EXIT_CODE","1"),
                          ("RENFO_CAPTURE_MARKETING","0"),("RENFO_CAPTURE_THEME","light")):
            with patch.object(p,"get_lease") as get:
                p.run({**env(),key:value})
                get.assert_not_called()
    def test_exact_lease(self):
        self.assertEqual(p.validate_lease(lease(),env(),("ipad","dark"),NOW),lease()["identity"])
        for k,v in [("app","iwatch"),("sourceCommit","c"*40),("fixtureSha256","d"*64),("buildNumber",2),
                    ("actionId","bad"),("workflowId",PRODUCT),("role","iphone"),("macOSBuild","beta")]:
            x=lease(); x["identity"][k]=v
            with self.assertRaises(ValueError): p.validate_lease(x,env(),("ipad","dark"),NOW)
        x=lease(); del x["identity"]["macOSBuild"]
        with self.assertRaises(ValueError): p.validate_lease(x,env(),("ipad","dark"),NOW)
        x=lease(); x["headers"]={"Content-Type":"application/zip"}
        with self.assertRaises(ValueError):p.validate_lease(x,env(),("ipad","dark"),NOW)
        with self.assertRaises(ValueError):p.validate_lease(lease(),env(),("ipad","dark"),NOW+timedelta(hours=3))
    def test_actual_host_and_no_lease(self):
        with patch.object(p.subprocess,"check_output",return_value="26C91\n"):
            p.verify_host_build(lease()["identity"])
        with patch.object(p.subprocess,"check_output",return_value="26C62\n"):
            with self.assertRaises(ValueError):p.verify_host_build(lease()["identity"])
        with patch.object(p,"get_lease",return_value=None),patch.object(p,"put_archive") as put:
            p.run(env());put.assert_not_called()
    def test_archive_deterministic_and_checksum_bound(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); (root/"dark").mkdir()
            manifest={"files":{}}
            for path in p.expected_paths(("ipad","dark")):
                (root/path).write_bytes(b"test")
                manifest["files"][path]={"bytes":4,"sha256":hashlib.sha256(b"test").hexdigest()}
            (root/"capture.json").write_text(json.dumps(manifest))
            a=p.archive_native(root,("ipad","dark")); self.assertEqual(a,p.archive_native(root,("ipad","dark")))
            with zipfile.ZipFile(io.BytesIO(a)) as z:self.assertEqual(set(z.namelist()),set(manifest["files"])|{"capture.json"})
            (root/"dark/explore.png").write_bytes(b"wrong")
            with self.assertRaises(ValueError):p.archive_native(root,("ipad","dark"))
    def test_native_result_exact_device_and_action(self):
        import renfo_capture_evidence as e
        role="duo-inner"; theme="dark"; model="iPhone Duo"
        summary={"result":"Passed","passedTests":1,"failedTests":0,"skippedTests":0,
                 "devicesAndConfigurations":[{"device":{"deviceId":RUN,"modelName":"iPhone","osVersion":"27.3","osBuildNumber":"24C64","architecture":"arm64","platform":"iOS Simulator"}}]}
        def mock_xcrun(tool,*args):
            if args[0]=="get": return json.dumps(summary)
            target=Path(args[-1]); target.mkdir()
            items=[]
            for scene in e.PROFILES[role]["scenes"]:
                name=scene+".png"
                (target/name).write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"+struct.pack(">II",*e.PROFILES[role]["size"]))
                items.append({"suggestedHumanReadableName":"renfo-marketing-"+scene+".png","exportedFileName":name,"deviceId":RUN,"isAssociatedWithFailure":False})
            (target/"manifest.json").write_text(json.dumps([{"testIdentifier":"RenfoUITests/testPrivateMarketingCapture()","attachments":items}]))
        with tempfile.TemporaryDirectory() as d, patch.object(e,"xcrun",side_effect=mock_xcrun):
            root=Path(d); result=root/"test.xcresult";result.mkdir()
            e.export(role,result,root/"out",theme,SHA,FIXTURE,udid=RUN,cloud_run_id=ACTION,destination_model=model)
            manifest=json.loads((root/"out/capture.json").read_text())
            self.assertEqual(manifest["source"]["runID"],ACTION)
            self.assertEqual(manifest["build"]["device"],model)
            summary["devicesAndConfigurations"][0]["device"]["deviceId"]=PRODUCT
            with self.assertRaises(ValueError):e.export(role,result,root/"bad",theme,SHA,FIXTURE,udid=RUN,cloud_run_id=ACTION,destination_model=model)
    def test_flattened_python_import(self):
        with tempfile.TemporaryDirectory() as d:
            for file in ROOT.joinpath("ci_scripts").glob("*.py"):
                shutil.copy(file,Path(d)/file.name)
            r=subprocess.run([sys.executable,"-c","import renfo_studio_post_test"],cwd=d,env={"PYTHONDONTWRITEBYTECODE":"1"},capture_output=True)
            self.assertEqual(r.returncode,0,r.stderr)
    def test_flattened_shell_release_noop(self):
        hook=ROOT/"ci_scripts/ci_post_xcodebuild.sh"
        r=subprocess.run(["/bin/bash",str(hook)],env={"CI_BRANCH":"main","CI_XCODEBUILD_ACTION":"archive"},capture_output=True)
        self.assertEqual(r.returncode,0)
if __name__=="__main__":unittest.main()
