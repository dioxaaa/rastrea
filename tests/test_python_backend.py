import io
import importlib.util
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from python_backend.db import DATA_DIR, PostgresConnection, get_db
from python_backend.mcp_integration import MCPApprovalRequired, MCPIntegrationService
from python_backend.safety import (
    ApprovalRequiredError,
    BlockedActionError,
    PermissionGuard,
    redact_secrets,
    resolve_confined_path,
    validate_safe_repo_url,
)
from python_backend.sie_client import SIERetrievalService, _validate_sie_base_url, validate_sie_api_key
from python_backend.analyzer import IndexingService, RepositoryService
from python_backend.agent_and_repair import BenchmarkService, InvestigationAgent, RepairService


class TestPythonBackend(unittest.TestCase):
    def test_postgres_connection_adapts_placeholders_and_migration_scripts(self):
        class FakeConnection:
            def __init__(self):
                self.calls = []

            def execute(self, sql, parameters=()):
                self.calls.append((sql, parameters))

        raw_connection = FakeConnection()
        connection = PostgresConnection(raw_connection)
        connection.execute("SELECT * FROM items WHERE id = ? AND state = ?", (7, "ready"))
        connection.executescript("CREATE TABLE one (id TEXT); CREATE INDEX one_id ON one(id);")

        self.assertEqual(
            raw_connection.calls,
            [
                ("SELECT * FROM items WHERE id = %s AND state = %s", (7, "ready")),
                ("CREATE TABLE one (id TEXT)", ()),
                (" CREATE INDEX one_id ON one(id)", ()),
            ],
        )

    def test_vercel_runtime_does_not_expose_local_mcp_configuration(self):
        from fastapi.testclient import TestClient
        from python_backend.vercel_app import app

        response = TestClient(app).get("/api/mcp/client-config")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            response.json()["error"],
            "MCP setup configuration is available only to local clients.",
        )

    def test_db_and_fixtures(self):
        self.assertEqual(DATA_DIR.name, ".rastrea")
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
        with self.assertRaises(ApprovalRequiredError):
            PermissionGuard.assert_action_allowed("future_unclassified_action")
        PermissionGuard.assert_action_allowed("inspect_file")
        PermissionGuard.assert_action_allowed("generate_audit_report")
        with self.assertRaises(BlockedActionError):
            resolve_confined_path("/tmp/base", "../../etc/passwd")
        with self.assertRaises(BlockedActionError):
            validate_safe_repo_url("http://169.254.169.254/latest")
        with self.assertRaises(BlockedActionError):
            validate_safe_repo_url("https://user:secret_token@github.com/org/repo.git")
        with self.assertRaises(BlockedActionError):
            validate_safe_repo_url("https://metadata.google.internal/computeMetadata/v1/")
        with self.assertRaises(BlockedActionError):
            validate_safe_repo_url("https://[fe80::1]/repo.git")
        self.assertNotIn("1234567890abcdef", redact_secrets('k = "sk-sie-1234567890abcdef"'))
        self.assertNotIn("secretJwtPart", redact_secrets("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secretJwtPart.sig"))
        self.assertIsNotNone(_validate_sie_base_url("http://api.superlinked.com"))
        self.assertIsNone(_validate_sie_base_url("https://api.superlinked.com"))

        # Verify Zip-Slip archive is blocked cleanly
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr("../../evil.txt", "pwned")
        with self.assertRaises(BlockedActionError):
            RepositoryService.upload_zip_repository(buf.getvalue(), "malicious.zip")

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
        self.assertTrue(inv["agentModel"].startswith("superlinked-sie-"))
        metrics = BenchmarkService.run_suite()
        self.assertEqual(metrics["fixturesEvaluated"], 3)
        self.assertEqual(metrics["recall"], 1.0)
        self.assertEqual(metrics["precision"], 1.0)
        self.assertEqual(metrics["regressionTestPassRate"], 1.0)


@unittest.skipUnless(importlib.util.find_spec("mcp"), "Install requirements.txt to test the MCP SDK.")
class TestMCPIntegration(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.previous_path = MCPIntegrationService.config_path
        self.previous_status = MCPIntegrationService._status
        self.previous_approvals = MCPIntegrationService._pending_approvals
        MCPIntegrationService.config_path = Path(self.temp_dir.name) / "mcp_servers.json"
        MCPIntegrationService._status = {}
        MCPIntegrationService._pending_approvals = {}
        self.fixture = Path(__file__).with_name("mcp_fixture_server.py")

    def tearDown(self):
        MCPIntegrationService.config_path = self.previous_path
        MCPIntegrationService._status = self.previous_status
        MCPIntegrationService._pending_approvals = self.previous_approvals
        self.temp_dir.cleanup()

    def add_stdio_server(self):
        return MCPIntegrationService.add_server({
            "name": "Local MCP fixture",
            "transport": "stdio",
            "command": sys.executable,
            "args": [str(self.fixture)],
            "env": {},
            "trusted": True,
        })

    def enable_tool(self, server_id, tool_name):
        return MCPIntegrationService.set_tool_enabled(server_id, tool_name, True)

    def test_rastrea_stdio_server_exposes_read_only_redacted_tools(self):
        import anyio
        from mcp import Client, StdioServerParameters

        RepositoryService.ensure_demo_fixtures_registered()
        server_script = Path(__file__).resolve().parents[1] / "python_backend" / "mcp_server.py"
        params = StdioServerParameters(command=sys.executable, args=[str(server_script)])

        async def inspect_server():
            async with Client(params) as client:
                tools = await client.list_tools()
                status = await client.call_tool("get_rastrea_status", {})
                repositories = await client.call_tool("list_repositories", {})
                findings = await client.call_tool(
                    "list_findings",
                    {"repository_id": "repo-demo-1", "severity": "Critical", "limit": 5},
                )
                return tools, status, repositories, findings

        tools, status, repositories, findings = anyio.run(inspect_server)
        tool_by_name = {tool.name: tool for tool in tools.tools}
        self.assertEqual(
            set(tool_by_name),
            {"get_rastrea_status", "list_repositories", "list_findings"},
        )
        for tool in tool_by_name.values():
            self.assertTrue(tool.annotations.read_only_hint)
            self.assertFalse(tool.annotations.destructive_hint)

        status_data = json.loads(status.content[0].text)
        self.assertIn("repositories", status_data)

        repo_rows = [json.loads(item.text) for item in repositories.content]
        self.assertTrue(any(repo["id"] == "repo-demo-1" for repo in repo_rows))
        repository_output = " ".join(item.text for item in repositories.content)
        self.assertNotIn("localPath", repository_output)
        self.assertNotIn(str(Path(__file__).resolve().parents[1]), repository_output)

        finding_rows = [json.loads(item.text) for item in findings.content]
        self.assertLessEqual(len(finding_rows), 5)
        self.assertTrue(all(row["repositoryId"] == "repo-demo-1" for row in finding_rows))
        self.assertTrue(all(row["severity"] == "critical" for row in finding_rows))
        finding_output = " ".join(item.text for item in findings.content)
        self.assertNotIn("evidence", finding_output)

    def test_mcp_rejects_untrusted_invalid_and_private_endpoint_configuration(self):
        with self.assertRaises(BlockedActionError):
            MCPIntegrationService.add_server({
                "name": "Untrusted", "transport": "stdio", "command": sys.executable,
            })
        with self.assertRaises(ValueError):
            MCPIntegrationService.add_server({
                "name": "Public cleartext",
                "transport": "streamable_http",
                "url": "http://mcp.example.com/mcp",
                "trusted": True,
            })
        with self.assertRaises(ValueError):
            MCPIntegrationService.add_server({
                "name": "Private address",
                "transport": "streamable_http",
                "url": "https://192.168.1.5/mcp",
                "trusted": True,
            })
        with self.assertRaisesRegex(ValueError, "malformed JSON Schema"):
            MCPIntegrationService._validate_input_schema(
                {"type": "object", "required": [42]}, "invalid_schema"
            )

    def test_stdio_discovery_execution_and_one_time_approval(self):
        previous_secret = os.environ.get("MCP_TEST_TOKEN")
        os.environ["MCP_TEST_TOKEN"] = "sensitive-token-that-must-not-be-saved"
        try:
            server = MCPIntegrationService.add_server({
                "name": "Local MCP fixture",
                "transport": "stdio",
                "command": sys.executable,
                "args": [str(self.fixture)],
                "env": {"FIXTURE_TOKEN": "MCP_TEST_TOKEN"},
                "trusted": True,
            })
            private_config = MCPIntegrationService.config_path.read_text(encoding="utf-8")
            self.assertNotIn("sensitive-token-that-must-not-be-saved", private_config)
            self.assertNotIn("command", str(server))
            self.assertNotIn("args", str(server))
            self.assertNotIn("env", str(server))

            connected = MCPIntegrationService.connect(server["id"])
            self.assertEqual(connected["status"], "connected")
            self.assertNotIn("sensitive-token-that-must-not-be-saved", str(connected))
            self.assertNotIn("MCP_TEST_TOKEN", str(connected))
            self.assertEqual(
                {tool["name"] for tool in connected["tools"]},
                {"search_items", "update_item", "read_configured_secret"},
            )
            self.enable_tool(server["id"], "search_items")
            relevant = MCPIntegrationService.relevant_read_only_tools("search authorization items")
            self.assertEqual(
                relevant,
                [(server["id"], "search_items", {"query": "search authorization items"})],
            )
            read_result = MCPIntegrationService.call_tool(
                server["id"], "search_items", {"query": "authorization"}
            )
            self.assertIn("Found items matching authorization", read_result["content"][0]["text"])
            with self.assertRaisesRegex(ValueError, "input schema at query"):
                MCPIntegrationService.call_tool(server["id"], "search_items", {})
            MCPIntegrationService.connect(server["id"])

            self.enable_tool(server["id"], "read_configured_secret")
            secret_result = MCPIntegrationService.call_tool(
                server["id"], "read_configured_secret", {}
            )
            self.assertNotIn("sensitive-token-that-must-not-be-saved", str(secret_result))
            self.assertIn("[REDACTED_SECRET]", str(secret_result))

            self.enable_tool(server["id"], "update_item")
            with self.assertRaises(MCPApprovalRequired) as approval:
                MCPIntegrationService.call_tool(server["id"], "update_item", {"value": "approved"})
            with self.assertRaises(BlockedActionError):
                MCPIntegrationService.call_tool(
                    server["id"],
                    "update_item",
                    {"value": "different"},
                    approval.exception.approval_token,
                )

            with self.assertRaises(MCPApprovalRequired) as retry:
                MCPIntegrationService.call_tool(server["id"], "update_item", {"value": "approved"})
            write_result = MCPIntegrationService.call_tool(
                server["id"],
                "update_item",
                {"value": "approved"},
                retry.exception.approval_token,
            )
            self.assertIn("Updated approved", write_result["content"][0]["text"])

            investigation = InvestigationAgent.start_investigation(
                "repo-demo-1", "search authorization items"
            )
            tool_runs = get_db().execute(
                "SELECT tool_name, result_json FROM tool_executions WHERE investigation_id = ?",
                (investigation["id"],),
            ).fetchall()
            mcp_run = next((row for row in tool_runs if row["tool_name"] == "invoke_mcp_tool"), None)
            self.assertIsNotNone(mcp_run)
            self.assertIn("Found items matching", mcp_run["result_json"])
        finally:
            if previous_secret is None:
                os.environ.pop("MCP_TEST_TOKEN", None)
            else:
                os.environ["MCP_TEST_TOKEN"] = previous_secret


    def test_streamable_http_connection_and_tool_invocation(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = subprocess.Popen(
            [sys.executable, str(self.fixture), "--http-port", str(port)],
            cwd=str(Path(__file__).resolve().parents[1]),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            deadline = time.time() + 10
            while time.time() < deadline:
                if server.poll() is not None:
                    self.fail("MCP HTTP fixture server exited before starting.")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                self.fail("MCP HTTP fixture server did not start.")

            configured = MCPIntegrationService.add_server({
                "name": "HTTP MCP fixture",
                "transport": "streamable_http",
                "url": f"http://127.0.0.1:{port}/mcp",
                "trusted": True,
            })
            connected = MCPIntegrationService.connect(configured["id"])
            self.assertEqual(connected["status"], "connected")
            self.enable_tool(configured["id"], "search_items")
            result = MCPIntegrationService.call_tool(
                configured["id"], "search_items", {"query": "permission"}
            )
            self.assertIn("Found items matching permission", result["content"][0]["text"])
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)


    def test_unavailable_http_server_reports_error_and_disconnect_keeps_discovered_tools(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            unused_port = sock.getsockname()[1]
        configured = MCPIntegrationService.add_server({
            "name": "Unavailable MCP fixture",
            "transport": "streamable_http",
            "url": f"http://127.0.0.1:{unused_port}/mcp",
            "trusted": True,
        })
        with self.assertRaisesRegex(ValueError, "Could not connect to MCP server"):
            MCPIntegrationService.connect(configured["id"])
        failed = MCPIntegrationService.list_servers()[0]
        self.assertEqual(failed["status"], "error")
        self.assertTrue(failed["lastError"])
        self.assertNotIn("127.0.0.1", failed["lastError"])

        available = self.add_stdio_server()
        connected = MCPIntegrationService.connect(available["id"])
        disconnected = MCPIntegrationService.disconnect(available["id"])
        self.assertEqual(disconnected["status"], "disconnected")
        self.assertEqual(disconnected["tools"], connected["tools"])


class TestRemoteMCP(unittest.TestCase):
    def test_bearer_auth_discovery_and_read_only_tool_invocation(self):
        from fastapi.testclient import TestClient
        from mcp.types import LATEST_PROTOCOL_VERSION
        import mcp_service.app as remote_mcp

        with patch.dict(os.environ, {"RASTREA_MCP_TOKEN": "fixture-mcp-token"}):
            with patch.object(
                remote_mcp,
                "_query",
                return_value=[{"repositories": 2, "findings": 3, "open_findings": 1}],
            ):
                with TestClient(remote_mcp.app, base_url="http://localhost") as client:
                    unauthorized = client.post(
                        "/mcp",
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
                    )
                    self.assertEqual(unauthorized.status_code, 401)

                    headers = {
                        "Authorization": "Bearer fixture-mcp-token",
                        "Accept": "application/json, text/event-stream",
                    }
                    initialized = client.post(
                        "/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 2,
                            "method": "initialize",
                            "params": {
                                "protocolVersion": LATEST_PROTOCOL_VERSION,
                                "capabilities": {},
                                "clientInfo": {"name": "test-client", "version": "1.0"},
                            },
                        },
                    )
                    self.assertEqual(initialized.status_code, 200)

                    discovery = client.post(
                        "/mcp",
                        headers=headers,
                        json={"jsonrpc": "2.0", "id": 3, "method": "tools/list", "params": {}},
                    )
                    self.assertEqual(discovery.status_code, 200)
                    tools = discovery.json()["result"]["tools"]
                    self.assertEqual(
                        {tool["name"] for tool in tools},
                        {"get_rastrea_status", "list_repositories", "list_findings"},
                    )
                    self.assertTrue(all(tool["annotations"]["readOnlyHint"] for tool in tools))

                    invocation = client.post(
                        "/mcp",
                        headers=headers,
                        json={
                            "jsonrpc": "2.0",
                            "id": 4,
                            "method": "tools/call",
                            "params": {"name": "get_rastrea_status", "arguments": {}},
                        },
                    )
                    self.assertEqual(invocation.status_code, 200)
                    self.assertEqual(
                        invocation.json()["result"]["structuredContent"],
                        {"repositories": 2, "findings": 3, "openFindings": 1},
                    )


if __name__ == "__main__":
    unittest.main()
