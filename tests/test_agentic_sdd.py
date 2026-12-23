import importlib.util
import unittest
from pathlib import Path


MODULE_PATH = Path(__file__).parents[1] / ".sdd" / "bin" / "agentic_sdd.py"
SPEC = importlib.util.spec_from_file_location("agentic_sdd", MODULE_PATH)
assert SPEC and SPEC.loader
agentic_sdd = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(agentic_sdd)


class UnsupersededFailureTests(unittest.TestCase):
    def test_later_pass_for_same_requirement_resolves_failure(self):
        records = [
            {"command": "browser run 1", "outcome": "failed", "requirements": ["REQ-002"]},
            {"command": "browser run 2", "outcome": "passed", "requirements": ["REQ-002"]},
        ]

        self.assertEqual(agentic_sdd.unsuperseded_failed_commands(records), [])

    def test_failure_without_later_passing_evidence_still_blocks(self):
        records = [
            {"command": "browser run 1", "outcome": "failed", "requirements": ["REQ-002"]},
            {"command": "browser run 2", "outcome": "failed", "requirements": ["REQ-002"]},
            {"command": "unmapped check", "outcome": "failed", "requirements": []},
        ]

        self.assertEqual(
            agentic_sdd.unsuperseded_failed_commands(records),
            ["browser run 1", "browser run 2", "unmapped check"],
        )

    def test_each_requirement_on_multirequirement_failure_must_pass_later(self):
        records = [
            {
                "command": "combined run",
                "outcome": "failed",
                "requirements": ["REQ-001", "REQ-002"],
            },
            {"command": "CI rerun", "outcome": "passed", "requirements": ["REQ-001"]},
            {"command": "browser rerun", "outcome": "passed", "requirements": ["REQ-002"]},
        ]

        self.assertEqual(agentic_sdd.unsuperseded_failed_commands(records), [])


if __name__ == "__main__":
    unittest.main()
