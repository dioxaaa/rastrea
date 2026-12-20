from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

from mcp.server import MCPServer
from mcp.types import ToolAnnotations

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

mcp = MCPServer(
    name="RASTREA",
    title="RASTREA Authorization Auditor",
    instructions=(
        "Use these read-only tools to inspect repositories and authorization findings "
        "already indexed by the user's local RASTREA installation. Do not claim to have "
        "run a new audit; these tools do not modify data or start investigations."
    ),
    log_level=None,
)


def _safe_text(value: Any, limit: int = 1200) -> str:
    from python_backend.safety import redact_secrets

    return redact_secrets(str(value or ""))[:limit]


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False),
)
def get_rastrea_status() -> dict[str, Any]:
    """Get counts for indexed repositories and existing authorization findings."""
    from python_backend.db import _db_lock, get_db

    with _db_lock:
        db = get_db()
        repositories = db.execute("SELECT COUNT(*) AS count FROM repositories").fetchone()["count"]
        findings = db.execute("SELECT COUNT(*) AS count FROM findings").fetchone()["count"]
        open_findings = db.execute(
            "SELECT COUNT(*) AS count FROM findings WHERE status NOT IN ('repaired', 'verified', 'dismissed')"
        ).fetchone()["count"]
    return {
        "repositories": int(repositories),
        "findings": int(findings),
        "openFindings": int(open_findings),
    }


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False),
)
def list_repositories() -> list[dict[str, Any]]:
    """List repositories registered in RASTREA without exposing local filesystem paths."""
    from python_backend.analyzer import RepositoryService

    output = []
    for repo in RepositoryService.list():
        output.append({
            "id": repo["id"],
            "name": _safe_text(repo["name"], 200),
            "description": _safe_text(repo["description"]),
            "sourceType": repo["sourceType"],
            "indexingStatus": repo["indexingStatus"],
            "totalFiles": repo["totalFiles"],
            "relevantLines": repo["relevantLines"],
            "languages": repo["languages"],
            "frameworks": repo["frameworks"],
            "lastIndexedAt": repo["lastIndexedAt"],
        })
    return output


@mcp.tool(
    annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False),
)
def list_findings(
    repository_id: str | None = None,
    severity: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """List redacted authorization findings; optionally filter by repository ID or severity."""
    from python_backend.db import _db_lock, get_db

    if repository_id is not None and (
        not isinstance(repository_id, str) or not repository_id.strip() or len(repository_id) > 128
    ):
        raise ValueError("repository_id must be a non-empty repository ID.")
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 50:
        raise ValueError("limit must be an integer between 1 and 50.")

    severity_filter = None
    if severity is not None:
        allowed_severities = {"critical", "high", "medium", "low"}
        if not isinstance(severity, str) or severity.casefold() not in allowed_severities:
            raise ValueError("severity must be Critical, High, Medium, or Low.")
        severity_filter = severity.casefold()

    filters: list[str] = []
    parameters: list[Any] = []
    if repository_id is not None:
        filters.append("f.repository_id = ?")
        parameters.append(repository_id.strip())
    if severity_filter is not None:
        filters.append("f.severity = ?")
        parameters.append(severity_filter)
    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    parameters.append(limit)

    with _db_lock:
        rows = get_db().execute(
            f"""
            SELECT f.id, f.repository_id, r.name AS repository_name, f.rule_id, f.category,
                   f.title, f.severity, f.status, f.root_cause, f.explanation,
                   f.recommended_remediation, f.confidence, f.is_hypothesis, f.created_at
            FROM findings AS f
            JOIN repositories AS r ON r.id = f.repository_id
            {where_clause}
            ORDER BY f.created_at DESC
            LIMIT ?
            """,
            tuple(parameters),
        ).fetchall()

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


def main() -> None:
    os.chdir(PROJECT_ROOT)
    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
