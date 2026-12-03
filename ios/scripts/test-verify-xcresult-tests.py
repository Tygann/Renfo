#!/usr/bin/env python3
"""Regression tests for Xcode result validation, without macOS."""

import importlib.util
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location(
    "verify_xcresult", Path(__file__).with_name("verify-xcresult-tests.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def node(kind, name, *children, **extra):
    return dict(nodeType=kind, name=name, children=list(children), **extra)


def report(*bundles):
    return {"testNodes": [node("Test Plan", "Renfo", *bundles)]}


class ResultTests(unittest.TestCase):
    def test_swift_testing_execution_with_empty_xctest_sibling(self):
        empty = node("Test Suite", "Selected tests", result="Passed")
        suite = node("Test Suite", "Sync", node("Test Case", "runs(_:)", result="Passed",
                     nodeIdentifierURL="test://com.apple.xcode/Renfo/RenfoTests/Sync/runs(_:)"))
        paths = guard.executed_paths(report(node("Unit test bundle", "RenfoTests", empty, suite)))
        self.assertEqual(paths, {("RenfoTests", "Sync", "runs")})
        self.assertEqual(guard.missing_selectors(paths, ["RenfoTests", "RenfoTests/Sync"]), [])
        self.assertEqual(guard.missing_selectors(paths, ["RenfoTests/Missing"]), ["RenfoTests/Missing"])

    def test_every_specific_ui_selector_must_execute(self):
        suite = node("Test Suite", "SettingsTests",
                     node("Test Case", "testDark()", result="Passed", nodeIdentifier="SettingsTests/testDark()"),
                     node("Test Case", "testLight()", result="Skipped"))
        paths = guard.executed_paths(report(node("UI test bundle", "RenfoUITests.xctest", suite)))
        self.assertEqual(guard.missing_selectors(paths, [
            "RenfoUITests/SettingsTests/testDark", "RenfoUITests/SettingsTests/testLight",
        ]), ["RenfoUITests/SettingsTests/testLight"])

    def test_entirely_empty_result_does_not_satisfy_either_renfo_smoke(self):
        selectors = [
            "RenfoUITests/RenfoUITests/testSettingsRowsInLightAndDark",
            "RenfoUITests/RenfoUITests/testFestivalDetailsCanBeReopenedAfterGoingBack",
        ]
        self.assertEqual(guard.missing_selectors(guard.executed_paths(report()), selectors), selectors)

    def test_one_smoke_does_not_satisfy_the_other(self):
        selectors = [
            "RenfoUITests/RenfoUITests/testSettingsRowsInLightAndDark",
            "RenfoUITests/RenfoUITests/testFestivalDetailsCanBeReopenedAfterGoingBack",
        ]
        suite = node("Test Suite", "RenfoUITests",
                     node("Test Case", "testSettingsRowsInLightAndDark()", result="Passed"))
        paths = guard.executed_paths(report(node("UI test bundle", "RenfoUITests", suite)))
        self.assertEqual(guard.missing_selectors(paths, selectors), selectors[1:])

    def test_empty_or_skipped_does_not_satisfy_full_target(self):
        suite = node("Test Suite", "Sync", node("Test Case", "skip()", result="Skipped"), result="Passed")
        paths = guard.executed_paths(report(node("Unit test bundle", "RenfoTests", suite)))
        self.assertEqual(paths, set())
        self.assertEqual(guard.missing_selectors(paths, ["RenfoTests"]), ["RenfoTests"])

    def test_wrong_target_cannot_satisfy_matching_suite(self):
        paths = guard.executed_paths(report(node("Unit test bundle", "OtherTests",
            node("Test Suite", "Sync", node("Test Case", "test()", result="Expected Failure")))))
        self.assertEqual(guard.missing_selectors(paths, ["RenfoTests/Sync", "OtherTests/Sync"]),
                         ["RenfoTests/Sync"])

    def test_matching_prefix_must_end_at_component_boundary(self):
        paths = {("RenfoTests", "SyncTestsLonger", "testOther")}
        self.assertEqual(guard.missing_selectors(paths, ["RenfoTests/SyncTests"]),
                         ["RenfoTests/SyncTests"])

    def test_xctest_qualified_suite_is_normalized(self):
        suite = node("Test Suite", "RenfoUITests.SettingsTests",
                     node("Test Case", "testDark()", result="Passed"))
        paths = guard.executed_paths(report(node("UI test bundle", "RenfoUITests", suite)))
        self.assertEqual(guard.missing_selectors(paths, ["RenfoUITests/SettingsTests/testDark"]), [])


if __name__ == "__main__":
    unittest.main()
