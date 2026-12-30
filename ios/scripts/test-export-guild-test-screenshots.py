#!/usr/bin/env python3
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "export_guild_screenshots", Path(__file__).with_name("export-guild-test-screenshots.py"))
exporter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exporter)


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.raw, self.out = (Path(self.temp.name) / name for name in ("raw", "out"))
        self.raw.mkdir()

    def attachment(self, title, index=1):
        file = f"00000000-0000-4000-8000-{index:012d}.png"
        (self.raw / file).write_bytes(exporter.PNG_MAGIC)
        return {"suggestedHumanReadableName": f"{title}_0_00000000-0000-4000-8000-{index:012d}.png",
                "exportedFileName": file}

    def manifest(self, *rows):
        (self.raw / "manifest.json").write_text(json.dumps([
            {"testIdentifier": f"RenfoUITests/{method}()", "attachments": attachments}
            for method, attachments in rows]))

    def test_select_only_exact_test_and_title_pairs(self):
        self.manifest(("testGuildIdentityPrimaryBadgeConsent", [
            self.attachment("Guild overview", 1), self.attachment("Unknown screenshot", 2),
            self.attachment("Guild overview extra", 3), self.attachment("Accepted friend badge", 4),
            {"suggestedHumanReadableName": "Fixture accessibility tree_0_id.txt", "exportedFileName": "private.txt"}]),
            ("testOther", [self.attachment("Guild overview", 5)]))
        self.assertEqual(exporter.collect(self.raw, self.out), {("testGuildIdentityPrimaryBadgeConsent", "Guild overview")})
        self.assertEqual([p.name for p in self.out.iterdir()], ["Guild overview.png"])

    def test_reject_path_traversal_and_non_png(self):
        item = self.attachment("Guild overview")
        item["exportedFileName"] = "../secret.png"
        self.manifest(("testGuildIdentityPrimaryBadgeConsent", [item]))
        self.assertEqual(exporter.collect(self.raw, self.out), set())
        item = self.attachment("Guild overview")
        (self.raw / item["exportedFileName"]).write_text("not an image")
        self.manifest(("testGuildIdentityPrimaryBadgeConsent", [item]))
        with self.assertRaises(ValueError):
            exporter.collect(self.raw, self.out)

    def test_all_names_required_only_on_success(self):
        self.manifest()
        with self.assertRaises(ValueError):
            exporter.collect(self.raw, self.out, require_all=True)
        rows = []
        i = 0
        for method, titles in exporter.ALLOWED.items():
            attachments = []
            for title in titles:
                i += 1
                attachments.append(self.attachment(title, i))
            rows.append((method, attachments))
        self.manifest(*rows)
        self.assertEqual(len(exporter.collect(self.raw, self.out, require_all=True)), i)

    def test_duo_suite_requires_only_its_exact_subset(self):
        rows = []
        i = 0
        for method, titles in exporter.DUO_ALLOWED.items():
            attachments = []
            for title in titles:
                i += 1
                attachments.append(self.attachment(title, i))
            rows.append((method, attachments))
        self.manifest(*rows)
        self.assertEqual(len(exporter.collect(self.raw, self.out, True, exporter.DUO_ALLOWED)), i)
        self.assertFalse((self.out / "Accepted friend badge.png").exists())
        with self.assertRaises(ValueError):
            exporter.collect(self.raw, self.out, True)
        self.assertEqual(len(exporter.ALLOWED["testGuildIdentityHUDAtAccessibilitySize"]), 1)

    def test_duplicate_rejected(self):
        self.manifest(("testGuildIdentityPrimaryBadgeConsent", [
            self.attachment("Guild overview", 1), self.attachment("Guild overview", 2)]))
        with self.assertRaises(ValueError):
            exporter.collect(self.raw, self.out)


if __name__ == "__main__":
    unittest.main()
