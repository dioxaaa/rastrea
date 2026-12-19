from __future__ import annotations

import ipaddress
import re
import socket
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .db import _db_lock, get_db, new_id, now_iso


class BlockedActionError(Exception):
    pass


class ApprovalRequiredError(Exception):
    pass


SECRET_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"sk-sie-[A-Za-z0-9_-]{8,}"),
    re.compile(r"sk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"ghp_[0-9A-Za-z]{20,}"),
    re.compile(r"github_pat_[0-9A-Za-z_]{20,}"),
    re.compile(r"xox[baprs]-[0-9A-Za-z-]{10,}"),
    re.compile(r"\bBearer\s+(?:sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+)"),
    re.compile(r"-----BEGIN [A-Z ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+ PRIVATE KEY-----"),
    re.compile(r'(password|secret|api_key|apikey|token)\s*[:=]\s*["\']([^"\'\n]{8,})["\']', re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    output = text
    for pattern in SECRET_PATTERNS:
        def _repl(match: re.Match[str]) -> str:
            if match.lastindex and match.lastindex >= 1:
                return f'{match.group(1)}: "[REDACTED_SECRET]"'
            if match.group(0).lower().startswith("bearer "):
                return "Bearer [REDACTED_SECRET]"
            return "[REDACTED_SECRET]"
        output = pattern.sub(_repl, output)
    return output


ALWAYS_BLOCKED_ACTIONS = {
    "delete_repository",
    "push_branch",
    "deploy_changes",
    "arbitrary_shell",
    "modify_production",
    "expose_secrets",
}

APPROVAL_REQUIRED_ACTIONS = {
    "apply_patch",
    "write_test",
    "install_dependencies",
    "run_repository_tests",
    "run_targeted_tests",
    "run_build",
    "modify_db_migrations",
}

READ_ONLY_ACTIONS = {
    "search_repository",
    "semantic_search",
    "inspect_file",
    "inspect_symbol",
    "find_api_routes",
    "inspect_authentication",
    "inspect_role_definitions",
    "inspect_database_policies",
    "inspect_dependencies",
    "inspect_tests",
    "build_authorization_graph",
    "analyze_access_consistency",
    "generate_repair_plan",
    "generate_patch",
    "inspect_diff",
    "generate_audit_report",
}


class AuditService:
    @staticmethod
    def log(
        *,
        repository_id: str | None,
        actor: str,
        action_type: str,
        resource_type: str,
        resource_id: str,
        decision: str,
        details: str,
    ) -> dict[str, Any]:
        with _db_lock:
            db = get_db()
            rec = {
                "id": new_id("aud"),
                "repositoryId": repository_id,
                "actor": actor,
                "actionType": action_type,
                "resourceType": resource_type,
                "resourceId": resource_id,
                "decision": decision,
                "details": redact_secrets(details),
                "createdAt": now_iso(),
            }
            db.execute(
                """INSERT INTO audit_logs
                   (id, repository_id, actor, action_type, resource_type, resource_id, decision, details, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    rec["id"],
                    rec["repositoryId"],
                    rec["actor"],
                    rec["actionType"],
                    rec["resourceType"],
                    rec["resourceId"],
                    rec["decision"],
                    rec["details"],
                    rec["createdAt"],
                ),
            )
            return rec

    @staticmethod
    def list(limit: int = 100, repository_id: str | None = None) -> list[dict[str, Any]]:
        safe_limit = max(1, min(500, int(limit)))
        with _db_lock:
            db = get_db()
            if repository_id:
                rows = db.execute(
                    "SELECT * FROM audit_logs WHERE repository_id = ? ORDER BY created_at DESC LIMIT ?",
                    (repository_id, safe_limit),
                ).fetchall()
            else:
                rows = db.execute(
                    "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?",
                    (safe_limit,),
                ).fetchall()
            return [
                {
                    "id": str(r["id"]),
                    "repositoryId": str(r["repository_id"]) if r["repository_id"] else None,
                    "actor": str(r["actor"]),
                    "actionType": str(r["action_type"]),
                    "resourceType": str(r["resource_type"]),
                    "resourceId": str(r["resource_id"]),
                    "decision": str(r["decision"]),
                    "details": str(r["details"]),
                    "createdAt": str(r["created_at"]),
                }
                for r in rows
            ]


def resolve_confined_path(base_dir: str | Path, rel_or_target: str) -> Path:
    resolved_base = Path(base_dir).resolve()
    resolved_target = (resolved_base / rel_or_target).resolve()
    if resolved_target != resolved_base and resolved_base not in resolved_target.parents:
        AuditService.log(
            repository_id=None,
            actor="PermissionGuard",
            action_type="path_traversal_attempt",
            resource_type="filesystem",
            resource_id=rel_or_target,
            decision="blocked",
            details=f"Blocked path traversal outside confined base directory: {rel_or_target}",
        )
        raise BlockedActionError(f"Path escapes confined repository boundary: {rel_or_target}")
    return resolved_target


def _is_disallowed_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return bool(
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_reserved
        or ip_obj.is_multicast
        or ip_obj.is_unspecified
        or not ip_obj.is_global
    )


def validate_safe_repo_url(raw_url: str) -> str:
    cleaned = raw_url.strip()
    if not cleaned or any(ord(ch) < 32 or ch.isspace() for ch in cleaned):
        raise BlockedActionError("Repository URL contains invalid whitespace or control characters.")

    parsed = urlparse(cleaned)
    if parsed.scheme != "https" or not parsed.netloc:
        raise BlockedActionError("Only HTTPS Git repository URLs are permitted.")
    if parsed.username or parsed.password:
        AuditService.log(
            repository_id=None,
            actor="PermissionGuard",
            action_type="credential_url_blocked",
            resource_type="git_url",
            resource_id="[REDACTED_URL]",
            decision="blocked",
            details="Blocked Git repository URL containing embedded userinfo credentials.",
        )
        raise BlockedActionError("Repository URLs with embedded credentials are not permitted.")

    host = (parsed.hostname or "").lower().rstrip(".")
    if not host:
        raise BlockedActionError("Repository URL must specify a valid hostname.")

    blocked_hosts = {
        "localhost",
        "127.0.0.1",
        "0.0.0.0",
        "::1",
        "169.254.169.254",
        "metadata.google.internal",
        "metadata.goog",
    }
    is_private_ip = False
    try:
        ip_obj = ipaddress.ip_address(host)
        is_private_ip = _is_disallowed_ip(ip_obj)
    except ValueError:
        is_private_ip = False

    if (
        host in blocked_hosts
        or is_private_ip
        or host.startswith("10.")
        or host.startswith("192.168.")
        or re.match(r"^172\.(1[6-9]|2\d|3[0-1])\.", host)
        or host.endswith(".local")
        or host.endswith(".internal")
        or host.endswith(".localhost")
        or host.endswith(".localdomain")
    ):
        AuditService.log(
            repository_id=None,
            actor="PermissionGuard",
            action_type="ssrf_blocked_url",
            resource_type="git_url",
            resource_id=cleaned,
            decision="blocked",
            details=f"Blocked private/loopback/metadata host in repository URL: {host}",
        )
        raise BlockedActionError(f"Blocked private or loopback host: {host}")

    # Defense against DNS rebinding / nip.io style aliases resolving to private IPs
    try:
        addr_infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
        for info in addr_infos:
            resolved_ip = info[4][0].split("%")[0]
            try:
                ip_obj = ipaddress.ip_address(resolved_ip)
                if _is_disallowed_ip(ip_obj):
                    AuditService.log(
                        repository_id=None,
                        actor="PermissionGuard",
                        action_type="ssrf_blocked_dns",
                        resource_type="git_url",
                        resource_id=cleaned,
                        decision="blocked",
                        details=f"Blocked host {host} resolving to non-global IP {resolved_ip}",
                    )
                    raise BlockedActionError(f"Blocked host resolving to private or loopback address: {host}")
            except ValueError:
                continue
    except socket.gaierror:
        pass

    return cleaned


class PermissionGuard:
    @staticmethod
    def assert_action_allowed(
        action: str,
        *,
        repository_id: str | None = None,
        repair_plan_id: str | None = None,
        actor: str = "InvestigationAgent",
        resource_id: str | None = None,
    ) -> None:
        res_id = resource_id or repair_plan_id or action

        if action in ALWAYS_BLOCKED_ACTIONS:
            AuditService.log(
                repository_id=repository_id,
                actor=actor,
                action_type=action,
                resource_type="safety_boundary",
                resource_id=res_id,
                decision="blocked",
                details=f'Action "{action}" is permanently blocked by RASTREA safety policy.',
            )
            raise BlockedActionError(
                f'Safety policy blocks action "{action}". Repository deletion, branch pushes, deployments, and arbitrary shell execution are never allowed.'
            )

        if action in APPROVAL_REQUIRED_ACTIONS:
            if not repair_plan_id:
                AuditService.log(
                    repository_id=repository_id,
                    actor=actor,
                    action_type=action,
                    resource_type="repair_plan",
                    resource_id=res_id,
                    decision="blocked",
                    details=f'Action "{action}" attempted without an approved repair plan ID.',
                )
                raise ApprovalRequiredError(
                    f'Explicit human approval is required before executing "{action}".'
                )

            with _db_lock:
                db = get_db()
                approval = db.execute(
                    "SELECT id, status FROM approvals WHERE repair_plan_id = ? ORDER BY requested_at DESC LIMIT 1",
                    (repair_plan_id,),
                ).fetchone()

            if not approval or approval["status"] != "approved":
                status = approval["status"] if approval else "missing"
                AuditService.log(
                    repository_id=repository_id,
                    actor=actor,
                    action_type=action,
                    resource_type="repair_plan",
                    resource_id=repair_plan_id,
                    decision="blocked",
                    details=f'Action "{action}" blocked because human approval status is "{status}".',
                )
                raise ApprovalRequiredError(
                    f'Action "{action}" requires explicit human approval (current status: {status}).'
                )

        elif action not in READ_ONLY_ACTIONS:
            AuditService.log(
                repository_id=repository_id,
                actor=actor,
                action_type=action,
                resource_type="repair_plan",
                resource_id=res_id,
                decision="blocked",
                details=f'Action "{action}" attempted without an approved repair plan ID.',
            )
            raise ApprovalRequiredError(
                f'Explicit human approval is required before executing unclassified action "{action}".'
            )
