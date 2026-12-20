from __future__ import annotations

import argparse
import base64
import ipaddress
import json
import mimetypes
import os
import platform
import queue
import re
import sys
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from .agent_and_repair import (
    AGENT_TOOL_NAMES,
    ApprovalService,
    BenchmarkService,
    InvestigationAgent,
    RepairService,
    VerificationService,
    subscribe_sse,
    unsubscribe_sse,
)
from .analyzer import (
    AuthorizationGraphService,
    FindingService,
    IndexingService,
    RepositoryService,
)
from .db import ROOT_DIR, _db_lock, get_db, now_iso
from .mcp_integration import MCPApprovalRequired, MCPIntegrationService
from .safety import ApprovalRequiredError, AuditService, BlockedActionError, PermissionGuard, redact_secrets
from .sie_client import SIERetrievalService


def _load_dotenv() -> None:
    env_file = ROOT_DIR / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8", errors="replace").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        os.environ.setdefault(k, v)


def bootstrap_demo_fixtures() -> None:
    get_db()
    repos = RepositoryService.ensure_demo_fixtures_registered()
    for repo in repos:
        if repo["indexingStatus"] == "pending":
            try:
                IndexingService.index_repository(repo["id"])
                SIERetrievalService.index_repository_symbols(repo["id"])
                AuthorizationGraphService.build_graph(repo["id"])
            except Exception as err:
                print(f"[python_backend] Failed initial fixture indexing for {repo['id']}: {err}", file=sys.stderr)


def build_offline_export() -> dict[str, Any]:
    repos = RepositoryService.list()
    details_by_repo = {}
    graphs_by_repo = {}
    for r in repos:
        rid = r["id"]
        det = RepositoryService.get_details(rid)
        if det:
            details_by_repo[rid] = det
        graphs_by_repo[rid] = AuthorizationGraphService.get_graph(rid)

    invs = InvestigationAgent.list()
    inv_details = {}
    for inv in invs:
        d = InvestigationAgent.get_details(inv["id"])
        if d:
            inv_details[inv["id"]] = d

    return {
        "exportedAt": now_iso(),
        "app": "RASTREA",
        "backendRuntime": f"Python {platform.python_version()}",
        "repositories": repos,
        "repositoryDetails": details_by_repo,
        "graphs": graphs_by_repo,
        "investigations": invs,
        "investigationDetails": inv_details,
        "findings": FindingService.list(),
        "repairs": RepairService.list(),
        "verifications": VerificationService.list(),
        "auditLogs": AuditService.list(200),
        "benchmarks": BenchmarkService.list_runs(),
    }


DIST_DIR = ROOT_DIR / "dist"


class RastreaHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    serve_static = True

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        pass

    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "geolocation=(), microphone=(), camera=()")

    def _send_json(self, status: int, payload: Any) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self._send_security_headers()
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        length_raw = self.headers.get("Content-Length", "0") or "0"
        try:
            length = int(length_raw)
        except ValueError as exc:
            raise ValueError("Invalid Content-Length header") from exc
        if length <= 0:
            return {}
        if length > 32 * 1024 * 1024:
            raise ValueError("Payload too large")
        body = self.rfile.read(length)
        if not body:
            return {}
        parsed = json.loads(body.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise ValueError("JSON request body must be an object")
        return parsed

    def _handle_error(self, err: Exception) -> None:
        msg = redact_secrets(str(err))
        if isinstance(err, BlockedActionError):
            self._send_json(403, {"error": msg, "code": "BLOCKED_SAFETY_POLICY"})
        elif isinstance(err, MCPApprovalRequired):
            self._send_json(409, {
                "error": msg,
                "code": "MCP_APPROVAL_REQUIRED",
                "approvalToken": err.approval_token,
            })
        elif isinstance(err, ApprovalRequiredError):
            self._send_json(409, {"error": msg, "code": "HUMAN_APPROVAL_REQUIRED"})
        else:
            self._send_json(400, {"error": msg})

    def _require_local_mcp_client(self) -> bool:
        try:
            peer = ipaddress.ip_address(self.client_address[0].split("%")[0])
        except ValueError:
            return False
        if not peer.is_loopback:
            return False
        forwarded = self.headers.get("X-Forwarded-For")
        if forwarded:
            try:
                client_ip = ipaddress.ip_address(forwarded.split(",", 1)[0].strip())
            except ValueError:
                return False
            return client_ip.is_loopback
        return True

    def _serve_dist(self, req_path: str) -> None:
        if not DIST_DIR.exists():
            self._send_json(404, {"error": "Static dist/ build not found. Run npm run build first."})
            return
        clean = req_path.lstrip("/") or "index.html"
        target = (DIST_DIR / clean).resolve()
        if DIST_DIR.resolve() not in target.parents and target != DIST_DIR.resolve():
            self._send_json(403, {"error": "Forbidden"})
            return
        if not target.exists() or target.is_dir():
            target = DIST_DIR / "index.html"
        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self._send_security_headers()
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if not path.startswith("/api/"):
            if self.serve_static:
                self._serve_dist(path)
            else:
                self._send_json(404, {"error": "Not found"})
            return

        try:
            if path == "/api/mcp/servers":
                if not self._require_local_mcp_client():
                    self._send_json(403, {"error": "MCP server management is available only to local clients."})
                    return
                self._send_json(200, MCPIntegrationService.list_servers())
                return

            if path == "/api/mcp/client-config":
                if not self._require_local_mcp_client():
                    self._send_json(403, {"error": "MCP setup configuration is available only to local clients."})
                    return
                self._send_json(200, {
                    "command": sys.executable,
                    "args": [str(Path(__file__).resolve().with_name("mcp_server.py"))],
                })
                return

            if path == "/api/health":
                sie = SIERetrievalService.check_health()
                self._send_json(200, {
                    "status": "ok",
                    "backendRuntime": f"Python {platform.python_version()} (stdlib ThreadingHTTPServer + sqlite3)",
                    "superlinkedConfigured": bool(sie.get("configured")),
                    "sieEngine": f"Superlinked SIE ({sie.get('encodeModel', 'BAAI/bge-m3')} + {sie.get('scoreModel', 'Qwen/Qwen3-Reranker-0.6B')})",
                    "sie": sie,
                    "agentToolsCount": len(AGENT_TOOL_NAMES),
                })
                return

            if path == "/api/overview":
                with _db_lock:
                    db = get_db()
                    repo_row = db.execute("SELECT COUNT(*) as c, COALESCE(SUM(relevant_lines), 0) as l FROM repositories").fetchone()
                    active_inv = db.execute("SELECT COUNT(*) as c FROM investigations WHERE status IN ('running', 'queued', 'awaiting_approval')").fetchone()["c"]
                    conf_f = db.execute("SELECT COUNT(*) as c FROM findings WHERE is_hypothesis = 0").fetchone()["c"]
                    hyps = db.execute("SELECT COUNT(*) as c FROM findings WHERE is_hypothesis = 1").fetchone()["c"]
                    app_rep = db.execute("SELECT COUNT(*) as c FROM approvals WHERE status = 'approved'").fetchone()["c"]
                    ver = db.execute("SELECT COUNT(*) as total, SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END) as passed FROM verification_runs").fetchone()
                    blk = db.execute("SELECT COUNT(*) as c FROM audit_logs WHERE decision = 'blocked'").fetchone()["c"]
                    finding_rows = db.execute("SELECT id, status, created_at FROM findings").fetchall()
                    plan_rows = db.execute("SELECT id, finding_id, status, created_at FROM repair_plans").fetchall()
                    ver_rows = db.execute("SELECT repair_plan_id, status, executed_at FROM verification_runs WHERE status = 'passed' ORDER BY executed_at ASC").fetchall()

                resolved_by_plan: dict[str, str] = {}
                for vr in ver_rows:
                    pid = str(vr["repair_plan_id"])
                    if pid not in resolved_by_plan:
                        resolved_by_plan[pid] = str(vr["executed_at"])[:10]

                resolved_by_finding: dict[str, str] = {}
                for pr in plan_rows:
                    fid = str(pr["finding_id"])
                    pid = str(pr["id"])
                    if pid in resolved_by_plan:
                        d = resolved_by_plan[pid]
                        if fid not in resolved_by_finding or d < resolved_by_finding[fid]:
                            resolved_by_finding[fid] = d
                    elif str(pr["status"]) == "applied":
                        d = str(pr["created_at"])[:10]
                        if fid not in resolved_by_finding or d < resolved_by_finding[fid]:
                            resolved_by_finding[fid] = d

                today_dt = datetime.now(timezone.utc).date()
                findings_trend: list[dict[str, Any]] = []
                resolved_statuses = {"repaired", "verified", "dismissed"}
                for offset in range(6, -1, -1):
                    day_dt = today_dt - timedelta(days=offset)
                    day_iso = day_dt.isoformat()
                    day_label = "Today" if offset == 0 else day_dt.strftime("%b %d").replace(" 0", " ")
                    open_cnt = 0
                    resolved_cnt = 0
                    for fr in finding_rows:
                        opened_day = str(fr["created_at"])[:10]
                        if opened_day > day_iso:
                            continue
                        fid = str(fr["id"])
                        st = str(fr["status"])
                        is_res = st in resolved_statuses
                        res_day = resolved_by_finding.get(fid) or (opened_day if is_res else None)
                        if is_res and res_day is not None and res_day <= day_iso:
                            resolved_cnt += 1
                        else:
                            open_cnt += 1
                    findings_trend.append({
                        "date": day_iso,
                        "label": day_label,
                        "openFindings": open_cnt,
                        "resolvedFindings": resolved_cnt,
                        "totalFindings": open_cnt + resolved_cnt,
                    })

                total_ver = int(ver["total"] or 0)
                passed_ver = int(ver["passed"] or 0)
                rate = round((passed_ver / total_ver) * 100, 1) if total_ver > 0 else 0
                sie = SIERetrievalService.check_health()
                benchmarks = BenchmarkService.list_runs()
                self._send_json(200, {
                    "stats": {
                        "connectedRepositories": int(repo_row["c"]),
                        "indexedSourceLines": int(repo_row["l"]),
                        "activeInvestigations": int(active_inv),
                        "confirmedFindings": int(conf_f),
                        "unverifiedHypotheses": int(hyps),
                        "approvedRepairs": int(app_rep),
                        "successfulVerificationRate": rate,
                        "unsafeActionsBlocked": int(blk),
                    },
                    "findingsTrend": findings_trend,
                    "sie": sie,
                    "backendRuntime": f"Python {platform.python_version()} (ThreadingHTTPServer + sqlite3)",
                    "superlinkedConfigured": bool(sie.get("configured")),
                    "sieEngine": f"Superlinked SIE ({sie.get('encodeModel', 'BAAI/bge-m3')})",
                    "recentLogs": AuditService.list(12),
                    "latestBenchmark": benchmarks[0] if benchmarks else None,
                })
                return

            if path == "/api/offline/export":
                payload = build_offline_export()
                raw = json.dumps(payload, indent=2).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="rastrea-offline-snapshot.json"')
                self.send_header("Content-Length", str(len(raw)))
                self._send_security_headers()
                self.end_headers()
                self.wfile.write(raw)
                return

            if path == "/api/repositories":
                self._send_json(200, RepositoryService.list())
                return

            m = re.fullmatch(r"/api/repositories/([^/]+)", path)
            if m:
                det = RepositoryService.get_details(m.group(1))
                if not det:
                    self._send_json(404, {"error": "Repository not found"})
                else:
                    self._send_json(200, det)
                return

            m = re.fullmatch(r"/api/repositories/([^/]+)/graph", path)
            if m:
                self._send_json(200, AuthorizationGraphService.get_graph(m.group(1)))
                return

            if path == "/api/investigations":
                rid = qs.get("repositoryId", [None])[0]
                self._send_json(200, InvestigationAgent.list(rid))
                return

            m = re.fullmatch(r"/api/investigations/([^/]+)/stream", path)
            if m:
                inv_id = m.group(1)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                q = subscribe_sse(inv_id)
                try:
                    self.wfile.write(b": connected\n\n")
                    self.wfile.flush()
                    while True:
                        try:
                            ev, data = q.get(timeout=15)
                            chunk = f"event: {ev}\ndata: {json.dumps(data)}\n\n".encode("utf-8")
                            self.wfile.write(chunk)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except Exception:
                    pass
                finally:
                    unsubscribe_sse(inv_id, q)
                return

            m = re.fullmatch(r"/api/investigations/([^/]+)", path)
            if m:
                det = InvestigationAgent.get_details(m.group(1))
                if not det:
                    self._send_json(404, {"error": "Investigation not found"})
                else:
                    self._send_json(200, det)
                return

            if path == "/api/findings":
                self._send_json(200, FindingService.list(
                    repository_id=qs.get("repositoryId", [None])[0],
                    severity=qs.get("severity", [None])[0],
                    status=qs.get("status", [None])[0],
                ))
                return

            m = re.fullmatch(r"/api/findings/([^/]+)", path)
            if m:
                f = FindingService.get_by_id(m.group(1))
                if not f:
                    self._send_json(404, {"error": "Finding not found"})
                else:
                    self._send_json(200, f)
                return

            if path == "/api/repairs":
                self._send_json(200, RepairService.list(qs.get("repositoryId", [None])[0]))
                return

            if path == "/api/verifications":
                self._send_json(200, VerificationService.list(qs.get("repositoryId", [None])[0]))
                return

            if path == "/api/audit-logs":
                try:
                    raw_limit = int(qs.get("limit", ["100"])[0])
                except (ValueError, TypeError):
                    raw_limit = 100
                limit = max(1, min(500, raw_limit))
                rid = qs.get("repositoryId", [None])[0]
                self._send_json(200, AuditService.list(limit, rid))
                return

            if path == "/api/benchmarks":
                self._send_json(200, BenchmarkService.list_runs())
                return

            if path == "/api/docs":
                self._send_json(200, {
                    "service": "RASTREA API (Python 3.11)",
                    "version": "1.1.0",
                    "runtime": f"Python {platform.python_version()}",
                    "agentTools": AGENT_TOOL_NAMES,
                    "mcp": {
                        "transports": ["stdio", "streamable_http"],
                        "localOnly": True,
                        "endpoints": [
                            "GET /api/mcp/servers",
                            "GET /api/mcp/client-config",
                            "POST /api/mcp/servers",
                            "POST /api/mcp/servers/{id}/connect",
                            "POST /api/mcp/servers/{id}/disconnect",
                            "POST /api/mcp/servers/{id}/enabled",
                            "POST /api/mcp/servers/{id}/tools/{name}/enabled",
                            "POST /api/mcp/servers/{id}/tools/{name}/call",
                            "DELETE /api/mcp/servers/{id}",
                        ],
                    },
                })
                return

            self._send_json(404, {"error": f"Unknown API endpoint: {path}"})
        except Exception as err:
            self._handle_error(err)

    def do_POST(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        try:
            body = self._read_json()

            if path.startswith("/api/mcp/"):
                if not self._require_local_mcp_client():
                    self._send_json(403, {"error": "MCP server management is available only to local clients."})
                    return
                if path == "/api/mcp/servers":
                    self._send_json(201, MCPIntegrationService.add_server(body))
                    return

                match = re.fullmatch(r"/api/mcp/servers/([^/]+)/connect", path)
                if match:
                    self._send_json(200, MCPIntegrationService.connect(match.group(1)))
                    return

                match = re.fullmatch(r"/api/mcp/servers/([^/]+)/disconnect", path)
                if match:
                    self._send_json(200, MCPIntegrationService.disconnect(match.group(1)))
                    return

                match = re.fullmatch(r"/api/mcp/servers/([^/]+)/enabled", path)
                if match:
                    self._send_json(
                        200,
                        MCPIntegrationService.set_enabled(match.group(1), body.get("enabled")),
                    )
                    return

                match = re.fullmatch(r"/api/mcp/servers/([^/]+)/tools/([^/]+)/enabled", path)
                if match:
                    from urllib.parse import unquote

                    self._send_json(
                        200,
                        MCPIntegrationService.set_tool_enabled(
                            match.group(1), unquote(match.group(2)), body.get("enabled")
                        ),
                    )
                    return

                match = re.fullmatch(r"/api/mcp/servers/([^/]+)/tools/([^/]+)/call", path)
                if match:
                    from urllib.parse import unquote

                    self._send_json(
                        200,
                        MCPIntegrationService.call_tool(
                            match.group(1),
                            unquote(match.group(2)),
                            body.get("arguments", {}),
                            body.get("approvalToken"),
                        ),
                    )
                    return
                self._send_json(404, {"error": "Unknown MCP server endpoint."})
                return

            if path == "/api/sie/check":
                sie = SIERetrievalService.check_health(True)
                if sie["mode"] == "live_sie" and (sie.get("vectorStats", {}).get("fallbackVectors", 0) > 0):
                    SIERetrievalService.sync_all_repositories_to_live_sie(False)
                    sie = SIERetrievalService.check_health(True)
                self._send_json(200, sie)
                return

            if path == "/api/sie/sync-all":
                res = SIERetrievalService.sync_all_repositories_to_live_sie(True)
                sie = SIERetrievalService.check_health(True)
                self._send_json(200, {**res, "sie": sie})
                return

            if path == "/api/repositories/git":
                url = body.get("url")
                if not url or not isinstance(url, str):
                    self._send_json(400, {"error": "Git repository HTTPS URL is required."})
                    return
                repo = RepositoryService.connect_git_repository(url, body.get("name"))
                IndexingService.index_repository(repo["id"])
                SIERetrievalService.index_repository_symbols(repo["id"])
                AuthorizationGraphService.build_graph(repo["id"])
                self._send_json(201, RepositoryService.get_by_id(repo["id"]))
                return

            if path == "/api/repositories/upload":
                b64 = body.get("base64Zip")
                if not b64 or not isinstance(b64, str):
                    self._send_json(400, {"error": "ZIP archive base64 payload is required."})
                    return
                if "," in b64[:64] and b64.lstrip().startswith("data:"):
                    b64 = b64.split(",", 1)[1]
                try:
                    buf = base64.b64decode(b64.strip(), validate=True)
                except Exception as exc:
                    raise ValueError("Invalid base64 ZIP payload.") from exc
                if len(buf) > 25 * 1024 * 1024:
                    self._send_json(400, {"error": "ZIP upload exceeds 25MB limit."})
                    return
                repo = RepositoryService.upload_zip_repository(buf, str(body.get("fileName") or "uploaded-repo"))
                IndexingService.index_repository(repo["id"])
                SIERetrievalService.index_repository_symbols(repo["id"])
                AuthorizationGraphService.build_graph(repo["id"])
                self._send_json(201, RepositoryService.get_by_id(repo["id"]))
                return

            m = re.fullmatch(r"/api/repositories/([^/]+)/index", path)
            if m:
                rid = m.group(1)
                repo = IndexingService.index_repository(rid)
                sie = SIERetrievalService.index_repository_symbols(rid)
                graph = AuthorizationGraphService.build_graph(rid)
                self._send_json(200, {
                    "repository": RepositoryService.get_by_id(rid) or repo,
                    "sie": sie,
                    "graphSummary": {"entities": len(graph["entities"]), "relationships": len(graph["relationships"])},
                })
                return

            m = re.fullmatch(r"/api/repositories/([^/]+)/search", path)
            if m:
                rid = m.group(1)
                q = body.get("query")
                if not q or not isinstance(q, str):
                    self._send_json(400, {"error": "Search query is required."})
                    return
                try:
                    req_limit = int(body.get("limit") or 8)
                except (ValueError, TypeError):
                    req_limit = 8
                safe_limit = max(1, min(25, req_limit))
                res = SIERetrievalService.semantic_search(
                    rid, q, layer=body.get("layer"), language=body.get("language"), limit=safe_limit
                )
                self._send_json(200, res)
                return

            m = re.fullmatch(r"/api/repositories/([^/]+)/graph/build", path)
            if m:
                self._send_json(200, AuthorizationGraphService.build_graph(m.group(1)))
                return

            if path == "/api/investigations":
                rid = body.get("repositoryId")
                if not rid:
                    self._send_json(400, {"error": "repositoryId is required"})
                    return
                repo = RepositoryService.get_by_id(rid)
                if not repo:
                    self._send_json(404, {"error": "Repository not found"})
                    return
                if repo["indexingStatus"] != "indexed":
                    IndexingService.index_repository(rid)
                    SIERetrievalService.index_repository_symbols(rid)
                inv = InvestigationAgent.start_investigation(rid, body.get("objective"))
                self._send_json(201, InvestigationAgent.get_details(inv["id"]))
                return

            m = re.fullmatch(r"/api/findings/([^/]+)/repair", path)
            if m:
                plan = FindingService.generate_repair_for_finding(m.group(1))
                full = next((p for p in RepairService.list(plan["repositoryId"]) if p["id"] == plan["id"]), None)
                self._send_json(201, full or plan)
                return

            m = re.fullmatch(r"/api/approvals/([^/]+)/decide", path)
            if m:
                dec = body.get("decision")
                if dec not in ("approved", "rejected"):
                    self._send_json(400, {"error": 'Decision must be "approved" or "rejected".'})
                    return
                self._send_json(200, ApprovalService.decide(m.group(1), dec, body.get("comment")))
                return

            m = re.fullmatch(r"/api/repairs/([^/]+)/apply", path)
            if m:
                self._send_json(200, RepairService.apply_approved_repair(m.group(1)))
                return

            m = re.fullmatch(r"/api/verifications/([^/]+)/run", path)
            if m:
                self._send_json(200, VerificationService.run_in_isolated_workspace(m.group(1)))
                return

            if path == "/api/safety/probe":
                action = str(body.get("action") or "push_branch")
                PermissionGuard.assert_action_allowed(
                    action,
                    repository_id=body.get("repositoryId"),
                    actor="SafetyPolicyProbe",
                )
                self._send_json(200, {"allowed": True})
                return

            if path == "/api/benchmarks/run":
                self._send_json(201, BenchmarkService.run_suite())
                return

            self._send_json(404, {"error": f"Unknown API endpoint: {path}"})
        except Exception as err:
            self._handle_error(err)

    def do_DELETE(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if not self._require_local_mcp_client():
            self._send_json(403, {"error": "MCP server management is available only to local clients."})
            return
        match = re.fullmatch(r"/api/mcp/servers/([^/]+)", path)
        if not match:
            self._send_json(404, {"error": "Unknown API endpoint."})
            return
        try:
            MCPIntegrationService.remove_server(match.group(1))
            self._send_json(200, {"removed": True})
        except Exception as err:
            self._handle_error(err)


def main() -> None:
    _load_dotenv()
    parser = argparse.ArgumentParser(description="RASTREA Python 3.11 Backend Server")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3000")))
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--api-only", action="store_true", help="Serve /api/* only (for Vite dev proxy)")
    args = parser.parse_args()

    RastreaHandler.serve_static = not args.api_only
    bootstrap_demo_fixtures()

    server = ThreadingHTTPServer((args.host, args.port), RastreaHandler)
    print(f"RASTREA Python {platform.python_version()} backend listening on http://{args.host}:{args.port} (static={'off' if args.api_only else 'on'})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
