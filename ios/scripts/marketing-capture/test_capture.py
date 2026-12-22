import hashlib
from pathlib import Path
import tempfile
import unittest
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

class EvidenceTest(unittest.TestCase):
    def test_duo_native_geometry_is_distinct(self):
        self.assertEqual(evidence.PROFILES["duo-inner"]["size"], (2853,2007))
        self.assertEqual(evidence.PROFILES["duo-outer"]["size"], (1398,2034))
        self.assertEqual(set(evidence.PROFILES["duo-outer"]["scenes"]) | set(evidence.PROFILES["duo-inner"]["scenes"]), set(evidence.SCENES))
    def test_wrong_size_rejected(self):
        with self.assertRaises(ValueError):
            evidence.validate_png(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"+b"\0"*8,(1206,2622))

if __name__ == "__main__": unittest.main()
