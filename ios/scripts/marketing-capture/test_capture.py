import hashlib
import os
import subprocess
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
import stage_fixture
import evidence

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
        r = self.run_hook(CI="TRUE", CI_WORKFLOW="Renfo Marketing Screenshots (Test Only)",
                          CI_BRANCH="arc/renfo-marketing-capture", CI_XCODEBUILD_ACTION="test-without-building",
                          RENFO_CAPTURE_MARKETING="1", RENFO_CAPTURE_PROFILE="ipad")
        self.assertEqual(r.returncode, 65)
        self.assertIn("wrong simulator runtime", r.stderr)

    def test_unrelated_release_is_untouched(self):
        r=self.run_hook(CI="TRUE",CI_WORKFLOW="Release",CI_BRANCH="main",CI_XCODEBUILD_ACTION="archive")
        self.assertEqual(r.returncode,0)
        self.assertEqual(r.stdout+r.stderr,"")

    def test_selected_capture_workflow_blocks_archive(self):
        r=self.run_hook(CI="TRUE", CI_WORKFLOW="Renfo Marketing Screenshots (Test Only)",
                        CI_BRANCH="arc/renfo-marketing-capture", CI_XCODEBUILD_ACTION="archive",
                        RENFO_CAPTURE_MARKETING="1", RENFO_CAPTURE_PROFILE="ipad")
        self.assertEqual(r.returncode,65)
        self.assertIn("only test actions",r.stderr)

    def test_wrong_branch_is_blocked_before_fetch(self):
        r=self.run_hook(CI="TRUE", CI_WORKFLOW="Renfo Marketing Screenshots (Test Only)",
                        CI_BRANCH="main", CI_XCODEBUILD_ACTION="build-for-testing")
        self.assertEqual(r.returncode,65)
        self.assertIn("wrong branch",r.stderr)

class EvidenceTest(unittest.TestCase):
    def test_duo_native_geometry_is_distinct(self):
        self.assertEqual(evidence.PROFILES["duo-inner"]["size"], (2853,2007))
        self.assertEqual(evidence.PROFILES["duo-outer"]["size"], (1398,2034))
        self.assertEqual(set(evidence.PROFILES["duo-outer"]["scenes"]) | set(evidence.PROFILES["duo-inner"]["scenes"]), set(evidence.SCENES))
    def test_wrong_size_rejected(self):
        with self.assertRaises(ValueError):
            evidence.validate_png(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"+b"\0"*8,(1206,2622))

if __name__ == "__main__": unittest.main()
