import os
import unittest

from python_backend.db import get_db
from python_backend.safety import (
    ApprovalRequiredError,
    BlockedActionError,
    PermissionGuard,
    redact_secrets,
    resolve_confined_path,
    validate_safe_repo_url,
)
from python_backend.sie_client import SIERetrievalService, validate_sie_api_key
from python_backend.analyzer import IndexingService, RepositoryService
from python_backend.agent_and_repair import BenchmarkService, InvestigationAgent, RepairService


class TestPythonBackend(unittest.TestCase):
    def test_db_and_fixtures(self):
        db = get_db()
        tables = {r["name"] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        for expected in (
            "organizations", "users", "repositories", "indexed_files", "code_symbols",
            "authorization_entities", "authorization_relationships", "investigations",
            "findings", "repair_plans", "patches", "approvals", "verification_runs", "audit_logs",
        ):
            self.assertIn(expected, tables)
        repos = RepositoryService.ensure_demo_fixtures_registered()
        self.assertEqual(len(repos), 3)

    def test_safety_controls(self):
        with self.assertRaises(BlockedActionError):
            PermissionGuard.assert_action_allowed("push_branch")
        with self.assertRaises(ApprovalRequiredError):
            PermissionGuard.assert_action_allowed("apply_patch")
        with self.assertRaises(BlockedActionError):
            resolve_confined_path("/tmp/base", "../../etc/passwd")
        with self.assertRaises(BlockedActionError):
            validate_safe_repo_url("http://169.254.169.254/latest")
        self.assertNotIn("1234567890abcdef", redact_secrets('k = "sk-sie-1234567890abcdef"'))

    def test_sie_key_validation(self):
        masked = validate_sie_api_key("sk-sie-MV9eH\u2026Kja9")
        self.assertTrue(masked["configured"])
        self.assertFalse(masked["valid"])
        prev = os.environ.get("SIE_API_KEY")
        os.environ["SIE_API_KEY"] = "sk-sie-MV9eH\u2026Kja9"
        try:
            h = SIERetrievalService.check_health(True)
            self.assertEqual(h["mode"], "local_fallback")
            self.assertNotIn("ByteString", h["lastError"] or "")
        finally:
            if prev is None:
                os.environ.pop("SIE_API_KEY", None)
            else:
                os.environ["SIE_API_KEY"] = prev

    def test_end_to_end_benchmark(self):
        IndexingService.index_repository("repo-demo-1")
        SIERetrievalService.index_repository_symbols("repo-demo-1")
        inv = InvestigationAgent.start_investigation("repo-demo-1")
        self.assertEqual(inv["status"], "awaiting_approval")
        metrics = BenchmarkService.run_suite()
        self.assertEqual(metrics["fixturesEvaluated"], 3)
        self.assertEqual(metrics["recall"], 1.0)
        self.assertEqual(metrics["precision"], 1.0)
        self.assertEqual(metrics["regressionTestPassRate"], 1.0)


if __name__ == "__main__":
    unittest.main()
