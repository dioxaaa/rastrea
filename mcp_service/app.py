from __future__ import annotations

import hmac
import json
import os
from typing import Any

from mcp.server import MCPServer
from mcp.types import ToolAnnotations
from mcp.server.transport_security import TransportSecuritySettings
import psycopg
from psycopg.rows import dict_row
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

if __package__:
    from .redaction import redact_secrets
else:
    from redaction import redact_secrets


def _query(sql: str, parameters: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("RASTREA data storage is not configured.")
    try:
        with psycopg.connect(database_url, row_factory=dict_row) as connection:
            return connection.execute(sql, parameters).fetchall()
    except Exception:
        raise RuntimeError("RASTREA data query failed.") from None


def _safe_text(value: Any, limit: int = 1200) -> str:
    return redact_secrets(str(value or ""))[:limit]


def _json_array(value: Any, field: str) -> list[Any]:
    try:
        parsed = json.loads(str(value))
    except (TypeError, ValueError):
        raise RuntimeError(f"Stored RASTREA {field} data is malformed.") from None
    if not isinstance(parsed, list):
        raise RuntimeError(f"Stored RASTREA {field} data is malformed.")
    return parsed


mcp = MCPServer(
    name="RASTREA",
    title="RASTREA Authorization Auditor",
    instructions=(
        "Use these read-only tools to inspect repositories and authorization findings "
        "already indexed by the user's RASTREA workspace. Do not claim to have run a new "
        "audit; these tools do not modify data or start investigations."
    ),
    log_level=None,
)


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False))
def get_rastrea_status() -> dict[str, int]:
    """Get counts for indexed repositories and existing authorization findings."""
    rows = _query(
        """
        SELECT
          (SELECT COUNT(*) FROM repositories) AS repositories,
          (SELECT COUNT(*) FROM findings) AS findings,
          (SELECT COUNT(*) FROM findings
           WHERE status NOT IN ('repaired', 'verified', 'dismissed')) AS open_findings
        """
    )
    row = rows[0]
    return {
        "repositories": int(row["repositories"]),
        "findings": int(row["findings"]),
        "openFindings": int(row["open_findings"]),
    }


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False))
def list_repositories() -> list[dict[str, Any]]:
    """List repositories without exposing local filesystem paths."""
    rows = _query(
        """
        SELECT id, name, description, source_type, indexing_status, total_files,
               relevant_lines, languages_json, frameworks_json, last_indexed_at
        FROM repositories
        ORDER BY is_synthetic_fixture DESC, created_at DESC
        LIMIT 100
        """
    )
    return [
        {
            "id": str(row["id"]),
            "name": _safe_text(row["name"], 200),
            "description": _safe_text(row["description"]),
            "sourceType": str(row["source_type"]),
            "indexingStatus": str(row["indexing_status"]),
            "totalFiles": int(row["total_files"]),
            "relevantLines": int(row["relevant_lines"]),
            "languages": _json_array(row["languages_json"], "languages"),
            "frameworks": _json_array(row["frameworks_json"], "frameworks"),
            "lastIndexedAt": row["last_indexed_at"],
        }
        for row in rows
    ]


@mcp.tool(annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False))
def list_findings(
    repository_id: str | None = None,
    severity: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """List redacted authorization findings with optional repository and severity filters."""
    if repository_id is not None and (
        not isinstance(repository_id, str) or not repository_id.strip() or len(repository_id) > 128
    ):
        raise ValueError("repository_id must be a non-empty repository ID.")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 50:
        raise ValueError("limit must be an integer between 1 and 50.")

    filters: list[str] = []
    parameters: list[Any] = []
    if repository_id is not None:
        filters.append("f.repository_id = %s")
        parameters.append(repository_id.strip())
    if severity is not None:
        allowed_severities = {"critical", "high", "medium", "low"}
        if not isinstance(severity, str) or severity.casefold() not in allowed_severities:
            raise ValueError("severity must be Critical, High, Medium, or Low.")
        filters.append("f.severity = %s")
        parameters.append(severity.casefold())

    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    parameters.append(limit)
    rows = _query(
        f"""
        SELECT f.id, f.repository_id, r.name AS repository_name, f.rule_id, f.category,
               f.title, f.severity, f.status, f.root_cause, f.explanation,
               f.recommended_remediation, f.confidence, f.is_hypothesis, f.created_at
        FROM findings AS f
        JOIN repositories AS r ON r.id = f.repository_id
        {where_clause}
        ORDER BY f.created_at DESC
        LIMIT %s
        """,
        tuple(parameters),
    )
    return [
        {
            "id": str(row["id"]),
            "repositoryId": str(row["repository_id"]),
            "repository": _safe_text(row["repository_name"], 200),
            "ruleId": _safe_text(row["rule_id"], 100),
            "category": _safe_text(row["category"], 100),
            "title": _safe_text(row["title"], 300),
            "severity": str(row["severity"]),
            "status": str(row["status"]),
            "summary": _safe_text(row["root_cause"]),
            "explanation": _safe_text(row["explanation"]),
            "recommendedRemediation": _safe_text(row["recommended_remediation"]),
            "confidence": float(row["confidence"]),
            "isHypothesis": bool(row["is_hypothesis"]),
            "createdAt": str(row["created_at"]),
        }
        for row in rows
    ]


class BearerAuthentication:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        expected = os.environ.get("RASTREA_MCP_TOKEN")
        if not expected:
            response = JSONResponse(
                {"error": "RASTREA MCP authentication is not configured."},
                status_code=503,
            )
            await response(scope, receive, send)
            return

        auth_values = [value for key, value in scope.get("headers", []) if key.lower() == b"authorization"]
        supplied = b""
        if len(auth_values) == 1:
            scheme, separator, credentials = auth_values[0].partition(b" ")
            if separator and scheme.lower() == b"bearer":
                supplied = credentials.strip()

        if not supplied or not hmac.compare_digest(supplied, expected.encode("utf-8")):
            response = JSONResponse(
                {"error": "A valid bearer token is required."},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await response(scope, receive, send)
            return

        await self.app(scope, receive, send)


def _transport_security() -> TransportSecuritySettings:
    if not os.environ.get("VERCEL"):
        allowed_hosts = {"localhost", "127.0.0.1"}
    else:
        allowed_hosts = {"rastrea-mcp.vercel.app"}
        deployment_host = os.environ.get("VERCEL_URL", "").strip()
        configured_host = os.environ.get("RASTREA_MCP_HOST", "").strip()
        allowed_hosts.update(host for host in (deployment_host, configured_host) if host)
    return TransportSecuritySettings(allowed_hosts=sorted(allowed_hosts))


app = BearerAuthentication(
    mcp.streamable_http_app(
        streamable_http_path="/mcp",
        stateless_http=True,
        json_response=True,
        transport_security=_transport_security(),
    )
)
