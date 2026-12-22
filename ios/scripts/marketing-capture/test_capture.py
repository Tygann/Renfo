import hashlib
import json
import os
import subprocess
import shutil
import sys
import time
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
import stage_fixture
import evidence
import framebuffer

class FixtureTest(unittest.TestCase):
    def test_unknown_zip_member_is_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t); z=root/"fixture.zip"
            with zipfile.ZipFile(z,"w") as f: f.writestr("../../../package.json","bad")
            with self.assertRaises(ValueError):
                stage_fixture.stage(z,hashlib.sha256(z.read_bytes()).hexdigest(),root)
    def test_hash_is_checked_before_staging(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t); z=root/"fixture.zip"; z.write_bytes(b"private")
            with self.assertRaises(ValueError): stage_fixture.stage(z,"0"*64,root)

class AppleGateTest(unittest.TestCase):
    WORKFLOW_PROFILES = {
        "Marketing Matrix iPhone Light (Private)": ("iphone", "light", "iPhone 18 Pro"),
        "Marketing Matrix iPhone Dark (Private)": ("iphone", "dark", "iPhone 18 Pro"),
        "Marketing Matrix iPad (Private)": ("ipad", "dark", "iPad Pro 13-inch (M5)"),
        "Marketing Matrix Duo Folded (Private)": ("duo-outer", "dark", "iPhone Duo"),
        "Marketing Matrix Duo Unfolded (Private)": ("duo-inner", "dark", "iPhone Duo"),
    }

    def setUp(self):
        self.hook=Path(__file__).resolve().parent.parent.parent/"ci_scripts/ci_pre_xcodebuild.sh"

    def run_hook(self, **env):
        return subprocess.run(["/bin/bash",str(self.hook)],env={**{"PATH":os.defpath},**env},capture_output=True,text=True)

    def test_isolated_cloud_scheme_runs_only_marketing_and_does_not_archive(self):
        project = Path(__file__).resolve().parents[2] / "Renfo.xcodeproj"
        scheme = ET.parse(project / "xcshareddata/xcschemes/Renfo.xcscheme").getroot()
        self.assertEqual(
            [test.get("Identifier") for test in scheme.findall("./TestAction/Testables/TestableReference/SelectedTests/Test")],
            ["RenfoUITests/testPrivateMarketingCapture()"],
        )
        self.assertEqual(
            [target.get("BlueprintName") for target in scheme.findall("./TestAction/Testables/TestableReference/BuildableReference")],
            ["RenfoUITests"],
        )
        entries = scheme.findall("./BuildAction/BuildActionEntries/BuildActionEntry")
        self.assertTrue(entries)
        self.assertTrue(all(entry.get("buildForArchiving") == "NO" for entry in entries))
        self.assertIsNone(scheme.find("ArchiveAction"))

    def test_cloud_capture_branch_gate_requires_no_fixture_for_wrong_destination(self):
        r = self.run_hook(CI="TRUE", CI_WORKFLOW="Marketing Matrix iPad (Private)",
                          CI_BRANCH="arc/renfo-marketing-capture", CI_XCODEBUILD_ACTION="test-without-building",
                          RENFO_CAPTURE_MARKETING="1", RENFO_CAPTURE_PROFILE="ipad", RENFO_CAPTURE_THEME="dark")
        self.assertEqual(r.returncode, 65)
        self.assertIn("wrong simulator runtime", r.stderr)

    def test_only_ci_scripts_is_needed_on_flat_apple_test_host(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            ci=root/"repository"/"ci_scripts"
            ci.mkdir(parents=True)
            hook=ci/self.hook.name
            shutil.copyfile(self.hook,hook)
            script=self.hook.with_name("renfo_capture_bridge.py")
            shutil.copyfile(script,ci/script.name)
            real=subprocess.run([sys.executable,str(ci/script.name),"iphone","bad-uuid","dark"],
                                cwd=ci,capture_output=True,text=True,timeout=10)
            self.assertNotEqual(real.returncode,0)
            self.assertIn("Expected exact simulator UUID",real.stderr)
            self.assertNotIn("ModuleNotFoundError",real.stderr)
            # Probe the launch without a simulator, preserving the real script’s name.
            (ci/script.name).write_text(
                "import json, os, pathlib, sys\n"
                "pathlib.Path(__file__).with_name('witness.json').write_text(json.dumps({"
                "'args':sys.argv[1:], 'url_present':'RENFO_CAPTURE_FIXTURE_URL' in os.environ,"
                "'hash_present':'RENFO_CAPTURE_FIXTURE_SHA256' in os.environ, 'r2_present':'MARKETING_R2_SECRET_ACCESS_KEY' in os.environ or 'MARKETING_R2_ACCESS_KEY_ID' in os.environ}))\n"
            )
            env={
                "PATH":os.defpath, "TMPDIR":str(root), "CI":"TRUE",
                "CI_WORKFLOW":"Marketing Matrix iPhone Light (Private)",
                "CI_BRANCH":"arc/renfo-marketing-capture", "CI_XCODEBUILD_ACTION":"test-without-building",
                "CI_TEST_DESTINATION_RUNTIME":"iOS 27.3", "CI_TEST_DESTINATION_DEVICE_TYPE":"iPhone 18 Pro",
                "CI_TEST_DESTINATION_UDID":"ABCDEF12-1234-1234-1234-1234567890AB",
                "RENFO_CAPTURE_MARKETING":"1", "RENFO_CAPTURE_PROFILE":"iphone", "RENFO_CAPTURE_THEME":"light",
                "RENFO_CAPTURE_FIXTURE_URL":"configure-only-fake-bearer",
                "RENFO_CAPTURE_FIXTURE_SHA256":"configure-only-fake-digest",
                "MARKETING_R2_ACCESS_KEY_ID":"configure-only-fake-key",
                "MARKETING_R2_SECRET_ACCESS_KEY":"configure-only-fake-secret",
            }
            r=subprocess.run(["/bin/bash",str(hook)],env=env,cwd=ci,capture_output=True,text=True,timeout=10)
            self.assertEqual(r.returncode,0,r.stderr)
            witness=ci/"witness.json"
            deadline=time.monotonic()+5
            while not witness.is_file() and time.monotonic()<deadline:
                time.sleep(.05)
            self.assertEqual(json.loads(witness.read_text()), {
                "args":["iphone","ABCDEF12-1234-1234-1234-1234567890AB","light"],
                "url_present":False,"hash_present":False,"r2_present":False,
            })
            self.assertFalse((ci.parent/"scripts").exists())
            self.assertNotIn("configure-only-fake",r.stdout+r.stderr)

    def test_all_five_named_workflows_enter_gate_only_with_exact_profile_and_theme(self):
        for workflow, (profile, theme, model) in self.WORKFLOW_PROFILES.items():
            with self.subTest(workflow=workflow):
                env = dict(CI="TRUE", CI_WORKFLOW=workflow, CI_BRANCH="arc/renfo-marketing-capture",
                           CI_XCODEBUILD_ACTION="test-without-building", RENFO_CAPTURE_MARKETING="1",
                           RENFO_CAPTURE_PROFILE=profile, RENFO_CAPTURE_THEME=theme)
                r = self.run_hook(**env)
                self.assertEqual(r.returncode, 65)
                self.assertIn("wrong simulator runtime", r.stderr)
                for bad in ({"RENFO_CAPTURE_PROFILE": "ipad" if profile != "ipad" else "iphone"},
                            {"RENFO_CAPTURE_THEME": "dark" if theme == "light" else "light"},
                            {"RENFO_CAPTURE_PROFILE": ""},
                            {"RENFO_CAPTURE_THEME": ""}):
                    with self.subTest(bad=bad):
                        refused = self.run_hook(**{**env, **bad, "CI_XCODEBUILD_ACTION": "build-for-testing"})
                        self.assertEqual(refused.returncode, 65)
                        self.assertIn("workflow/profile/appearance mismatch", refused.stderr)
                wrong_model = self.run_hook(**{
                    **env, "CI_TEST_DESTINATION_RUNTIME": "iOS 27.3",
                    "CI_TEST_DESTINATION_DEVICE_TYPE": "iPhone 18 Pro Max",
                    "CI_TEST_DESTINATION_UDID": "ABCDEF12-1234-1234-1234-1234567890AB",
                })
                self.assertEqual(wrong_model.returncode, 65)
                self.assertIn("wrong simulator model", wrong_model.stderr)

    def test_unlisted_names_are_untouched_even_with_capture_environment(self):
        for workflow in ("Renfo Marketing Screenshots (Test Only)",
                         "Marketing Matrix iPhone Light (Private) Copy",
                         "Marketing Matrix iPhone Light (Private) ",
                         "Release", ""):
            with self.subTest(workflow=workflow):
                r = self.run_hook(CI="TRUE", CI_WORKFLOW=workflow, CI_BRANCH="arc/renfo-marketing-capture",
                                  CI_XCODEBUILD_ACTION="build-for-testing", RENFO_CAPTURE_MARKETING="1",
                                  RENFO_CAPTURE_PROFILE="iphone", RENFO_CAPTURE_THEME="light")
                self.assertEqual(r.returncode, 0)
                self.assertEqual(r.stdout+r.stderr, "")

    def test_unrelated_release_is_untouched(self):
        r=self.run_hook(CI="TRUE",CI_WORKFLOW="Release",CI_BRANCH="main",CI_XCODEBUILD_ACTION="archive")
        self.assertEqual(r.returncode,0)
        self.assertEqual(r.stdout+r.stderr,"")

    def test_selected_capture_workflow_blocks_archive(self):
        r=self.run_hook(CI="TRUE", CI_WORKFLOW="Marketing Matrix iPad (Private)",
                        CI_BRANCH="arc/renfo-marketing-capture", CI_XCODEBUILD_ACTION="archive",
                        RENFO_CAPTURE_MARKETING="1", RENFO_CAPTURE_PROFILE="ipad", RENFO_CAPTURE_THEME="dark")
        self.assertEqual(r.returncode,65)
        self.assertIn("only test actions",r.stderr)

    def test_wrong_branch_is_blocked_before_fetch(self):
        r=self.run_hook(CI="TRUE", CI_WORKFLOW="Marketing Matrix iPad (Private)",
                        CI_BRANCH="main", CI_XCODEBUILD_ACTION="build-for-testing")
        self.assertEqual(r.returncode,65)
        self.assertIn("wrong branch",r.stderr)

class RunnerHandoffTest(unittest.TestCase):
    def test_writes_only_nonsecret_values_and_does_not_follow_symlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            r=Path(tmp); dest=r/framebuffer.CONFIG
            framebuffer.write_config(r, "iphone", "light", 1234)
            self.assertEqual(json.loads(dest.read_text()), {
                "profile": "iphone", "theme": "light", "writtenAtUnix": 1234,
            })
            self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
            dest.unlink()
            sentinel=r/"safe"; sentinel.write_text("unchanged")
            dest.symlink_to(sentinel)
            with self.assertRaises(ValueError):
                framebuffer.write_config(r, "iphone", "light", 1234)
            self.assertEqual(sentinel.read_text(), "unchanged")

    def test_refuses_unlisted_profile_or_theme_before_staging(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            for profile, theme in (("impossible","light"), ("iphone","secret")):
                with self.subTest(profile=profile, theme=theme):
                    with self.assertRaises(ValueError):
                        framebuffer.write_config(p, profile, theme, 1234)
            self.assertEqual(list(p.iterdir()), [])

    def test_private_scheme_reaches_file_fallback_when_environment_missing(self):
        project=Path(__file__).resolve().parents[2]/"Renfo.xcodeproj"
        scheme=ET.parse(project/"xcshareddata/xcschemes/Renfo.xcscheme").getroot()
        self.assertEqual(scheme.find("./TestAction").get("shouldUseLaunchSchemeArgsEnv"), "NO")
        ui=(project.parent/"UITests"/"RenfoUITests.swift").read_text()
        self.assertIn('(isCloud && env["RENFO_CAPTURE_MARKETING"] == "1")', ui)
        self.assertNotIn('XCTSkipUnless(isCloud ||', ui)
        key=scheme.find("./TestAction/EnvironmentVariables/EnvironmentVariable")
        self.assertEqual(key.attrib, {"key":"RENFO_CAPTURE_EXPECT_HANDOFF","value":"1","isEnabled":"YES"})

class EvidenceTest(unittest.TestCase):
    def test_duo_native_geometry_is_distinct(self):
        self.assertEqual(evidence.PROFILES["duo-inner"]["size"], (2853,2007))
        self.assertEqual(evidence.PROFILES["duo-outer"]["size"], (1398,2034))
        self.assertEqual(set(evidence.PROFILES["duo-outer"]["scenes"]) | set(evidence.PROFILES["duo-inner"]["scenes"]), set(evidence.SCENES))
    def test_wrong_size_rejected(self):
        with self.assertRaises(ValueError):
            evidence.validate_png(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"+b"\0"*8,(1206,2622))

if __name__ == "__main__": unittest.main()
