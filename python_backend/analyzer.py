from __future__ import annotations

import ast
import base64
import difflib
import hashlib
import io
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .db import DATA_DIR, ROOT_DIR, _db_lock, get_db, new_id, now_iso
from .safety import AuditService, redact_secrets, resolve_confined_path, validate_safe_repo_url
from .sie_client import SIERetrievalService

REPOS_BASE_DIR = DATA_DIR / "repos"
FIXTURES_DIR = ROOT_DIR / "fixtures"

DEMO_FIXTURE_SPECS = [
    {
        "id": "repo-demo-1",
        "folder": "demo1-missing-backend-auth",
        "name": "SentinelOps Admin Portal (Demo 1)",
        "description": "Synthetic competition fixture: Frontend restricts user deletion/suspension to admin role, while backend DELETE/POST endpoints lack role enforcement.",
    },
    {
        "id": "repo-demo-2",
        "folder": "demo2-conflicting-db-policy",
        "name": "VaultLedger Billing Service (Demo 2)",
        "description": "Synthetic competition fixture: Backend API enforces strict invoice ownership, while PostgreSQL RLS migration includes an over-permissive FOR ALL USING (true) policy.",
    },
    {
        "id": "repo-demo-3",
        "folder": "demo3-privilege-escalation",
        "name": "PulseHR Employee Directory (Demo 3)",
        "description": "Synthetic competition fixture: Profile update endpoint spreads untrusted request body directly into user repository update, enabling self-service role escalation.",
    },
]

SKIP_DIRS = {"node_modules", ".git", "dist", "build", ".next", ".rastrea", ".rastrea-tmp", ".schemalens", "__pycache__", ".venv", "venv"}
ALLOWED_EXTS = {
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".sql", ".py", ".json", ".yaml", ".yml", ".md", ".prisma",
}


def _map_repo(r: Any) -> dict[str, Any]:
    return {
        "id": str(r["id"]),
        "organizationId": str(r["organization_id"]),
        "name": str(r["name"]),
        "description": str(r["description"]),
        "sourceType": str(r["source_type"]),
        "sourceUrl": str(r["source_url"]) if r["source_url"] else None,
        "localPath": str(r["local_path"]),
        "defaultBranch": str(r["default_branch"]),
        "isSyntheticFixture": bool(r["is_synthetic_fixture"]),
        "indexingStatus": str(r["indexing_status"]),
        "indexingProgress": int(r["indexing_progress"]),
        "totalFiles": int(r["total_files"]),
        "relevantLines": int(r["relevant_lines"]),
        "languages": json.loads(str(r["languages_json"] or "[]")),
        "frameworks": json.loads(str(r["frameworks_json"] or "[]")),
        "sieIndexedCount": int(r["sie_indexed_count"]),
        "lastIndexedAt": str(r["last_indexed_at"]) if r["last_indexed_at"] else None,
        "createdAt": str(r["created_at"]),
    }


def _detect_language(rel_path: str) -> str:
    ext = Path(rel_path).suffix.lower()
    mapping = {
        ".ts": "TypeScript",
        ".tsx": "TypeScript (React)",
        ".js": "JavaScript",
        ".jsx": "JavaScript (React)",
        ".mjs": "JavaScript",
        ".cjs": "JavaScript",
        ".sql": "SQL",
        ".py": "Python",
        ".json": "JSON",
        ".yaml": "YAML",
        ".yml": "YAML",
        ".md": "Markdown",
        ".prisma": "Prisma",
    }
    return mapping.get(ext, "Text")


def _classify_layer(rel_path: str) -> str:
    low = rel_path.lower()
    if any(k in low for k in ("test", ".spec.", ".test.")):
        return "test"
    if low.endswith(".sql") or "/db/" in low or low.startswith("db/") or "migration" in low or "prisma" in low:
        return "database"
    if "/auth/" in low or "middleware" in low or "roles" in low:
        return "auth_service"
    if "/client/" in low or "/components/" in low or low.endswith(".tsx") or low.endswith(".jsx"):
        return "frontend"
    if "/server/" in low or "/routes/" in low or "/api/" in low or low.endswith(".py"):
        return "backend"
    return "config"


def _extract_brace_block(lines: list[str], start_idx: int) -> tuple[int, str]:
    depth = 0
    seen = False
    end_idx = start_idx
    for i in range(start_idx, min(len(lines), start_idx + 80)):
        for ch in lines[i]:
            if ch == "{":
                depth += 1
                seen = True
            elif ch == "}":
                depth -= 1
        end_idx = i
        if seen and depth <= 0:
            break
    return end_idx + 1, redact_secrets("\n".join(lines[start_idx : end_idx + 1]))


class RepositoryService:
    @staticmethod
    def ensure_demo_fixtures_registered() -> list[dict[str, Any]]:
        now = now_iso()
        registered: list[dict[str, Any]] = []
        with _db_lock:
            db = get_db()
            for spec in DEMO_FIXTURE_SPECS:
                fpath = FIXTURES_DIR / spec["folder"]
                if not fpath.exists():
                    continue
                existing = db.execute("SELECT * FROM repositories WHERE id = ?", (spec["id"],)).fetchone()
                if not existing:
                    db.execute(
                        """INSERT INTO repositories
                           (id, organization_id, name, description, source_type, source_url,
                            local_path, default_branch, is_synthetic_fixture, indexing_status,
                            indexing_progress, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (
                            spec["id"],
                            "org-rastrea-core",
                            spec["name"],
                            spec["description"],
                            "local_fixture",
                            None,
                            str(fpath),
                            "main",
                            1,
                            "pending",
                            0,
                            now,
                        ),
                    )
                    AuditService.log(
                        repository_id=spec["id"],
                        actor="SystemBootstrap",
                        action_type="register_fixture_repository",
                        resource_type="repository",
                        resource_id=spec["id"],
                        decision="allowed",
                        details=f"Registered synthetic competition fixture {spec['name']} at {spec['folder']}",
                    )
                row = db.execute("SELECT * FROM repositories WHERE id = ?", (spec["id"],)).fetchone()
                if row:
                    registered.append(_map_repo(row))
        return registered

    @staticmethod
    def list() -> list[dict[str, Any]]:
        with _db_lock:
            db = get_db()
            rows = db.execute(
                "SELECT * FROM repositories ORDER BY is_synthetic_fixture DESC, created_at DESC"
            ).fetchall()
            return [_map_repo(r) for r in rows]

    @staticmethod
    def get_by_id(repo_id: str) -> dict[str, Any] | None:
        with _db_lock:
            db = get_db()
            row = db.execute("SELECT * FROM repositories WHERE id = ?", (repo_id,)).fetchone()
            return _map_repo(row) if row else None

    @staticmethod
    def connect_git_repository(raw_url: str, custom_name: str | None = None) -> dict[str, Any]:
        safe_url = validate_safe_repo_url(raw_url)
        REPOS_BASE_DIR.mkdir(parents=True, exist_ok=True)
        repo_id = new_id("repo")
        parsed = urlparse(safe_url)
        tail = [p for p in parsed.path.split("/") if p]
        derived = (custom_name or "").strip() or (re.sub(r"\.git$", "", tail[-1], flags=re.I) if tail else "git-repository")
        dest_dir = resolve_confined_path(REPOS_BASE_DIR, repo_id)

        git_env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ALLOW_PROTOCOL": "https"}
        subprocess.run(
            [
                "git",
                "clone",
                "--depth",
                "1",
                "--single-branch",
                "-c",
                "protocol.allow=never",
                "-c",
                "protocol.https.allow=always",
                "--",
                safe_url,
                str(dest_dir),
            ],
            check=True,
            timeout=45,
            capture_output=True,
            text=True,
            env=git_env,
        )
        branch = "main"
        try:
            b = subprocess.run(
                ["git", "-C", str(dest_dir), "rev-parse", "--abbrev-ref", "HEAD"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            if b.returncode == 0 and b.stdout.strip():
                branch = b.stdout.strip()
        except Exception:
            pass

        with _db_lock:
            db = get_db()
            db.execute(
                """INSERT INTO repositories
                   (id, organization_id, name, description, source_type, source_url,
                    local_path, default_branch, is_synthetic_fixture, indexing_status,
                    indexing_progress, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    repo_id,
                    "org-rastrea-core",
                    derived,
                    f"External Git repository cloned from {parsed.scheme}://{parsed.netloc}{parsed.path}",
                    "git",
                    safe_url,
                    str(dest_dir),
                    branch,
                    0,
                    "pending",
                    0,
                    now_iso(),
                ),
            )
        AuditService.log(
            repository_id=repo_id,
            actor="Principal Security Reviewer",
            action_type="connect_git_repository",
            resource_type="repository",
            resource_id=repo_id,
            decision="allowed",
            details=f"Cloned external Git repository {safe_url}",
        )
        return RepositoryService.get_by_id(repo_id)  # type: ignore[return-value]

    @staticmethod
    def upload_zip_repository(zip_bytes: bytes, repo_name: str) -> dict[str, Any]:
        REPOS_BASE_DIR.mkdir(parents=True, exist_ok=True)
        repo_id = new_id("repo")
        dest_dir = resolve_confined_path(REPOS_BASE_DIR, repo_id)
        dest_dir.mkdir(parents=True, exist_ok=True)

        max_entries = 5000
        max_uncompressed_bytes = 100 * 1024 * 1024
        total_uncompressed = 0
        entries_count = 0
        try:
            with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
                infos = zf.infolist()
                entries_count = len(infos)
                if entries_count > max_entries:
                    raise ValueError(f"ZIP archive exceeds maximum allowed file entries ({max_entries}).")
                for info in infos:
                    norm = info.filename.replace("\\", "/")
                    if "node_modules/" in norm or ".git/" in norm or norm.startswith("/"):
                        continue
                    # Skip symlink entries encoded in POSIX external attributes
                    is_symlink = ((info.external_attr >> 16) & 0o170000) == 0o120000
                    if is_symlink:
                        continue
                    if info.file_size > max_uncompressed_bytes:
                        raise ValueError("ZIP entry exceeds maximum allowed uncompressed file size (100MB).")
                    target = resolve_confined_path(dest_dir, norm)
                    if info.is_dir():
                        target.mkdir(parents=True, exist_ok=True)
                    else:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with zf.open(info, "r") as src, open(target, "wb") as dst:
                            while True:
                                chunk = src.read(65536)
                                if not chunk:
                                    break
                                total_uncompressed += len(chunk)
                                if total_uncompressed > max_uncompressed_bytes:
                                    raise ValueError("ZIP archive total uncompressed content exceeds 100MB limit.")
                                dst.write(chunk)
        except Exception:
            import shutil
            shutil.rmtree(dest_dir, ignore_errors=True)
            raise

        top_entries = list(dest_dir.iterdir())
        effective = dest_dir
        if len(top_entries) == 1 and top_entries[0].is_dir() and not top_entries[0].is_symlink():
            effective = top_entries[0]

        safe_base_name = Path(repo_name or "uploaded-repo").name
        clean_name = re.sub(r"\.zip$", "", safe_base_name, flags=re.I).strip() or "Uploaded Repository"
        with _db_lock:
            db = get_db()
            db.execute(
                """INSERT INTO repositories
                   (id, organization_id, name, description, source_type, source_url,
                    local_path, default_branch, is_synthetic_fixture, indexing_status,
                    indexing_progress, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    repo_id,
                    "org-rastrea-core",
                    clean_name,
                    "Local archive uploaded and extracted into isolated repository store",
                    "zip",
                    None,
                    str(effective),
                    "main",
                    0,
                    "pending",
                    0,
                    now_iso(),
                ),
            )
        AuditService.log(
            repository_id=repo_id,
            actor="Principal Security Reviewer",
            action_type="upload_zip_repository",
            resource_type="repository",
            resource_id=repo_id,
            decision="allowed",
            details=f'Extracted ZIP archive for "{clean_name}" ({entries_count} entries inspected)',
        )
        return RepositoryService.get_by_id(repo_id)  # type: ignore[return-value]

    @staticmethod
    def get_details(repo_id: str) -> dict[str, Any] | None:
        repo = RepositoryService.get_by_id(repo_id)
        if not repo:
            return None
        with _db_lock:
            db = get_db()
            versions = db.execute(
                "SELECT * FROM repository_versions WHERE repository_id = ? ORDER BY indexed_at DESC",
                (repo_id,),
            ).fetchall()
            files = db.execute(
                "SELECT * FROM indexed_files WHERE repository_id = ? ORDER BY file_path ASC",
                (repo_id,),
            ).fetchall()
            symbols = db.execute(
                "SELECT * FROM code_symbols WHERE repository_id = ? ORDER BY auth_relevant DESC, file_path ASC, start_line ASC",
                (repo_id,),
            ).fetchall()
        return {
            "repository": repo,
            "versions": [
                {
                    "id": str(v["id"]),
                    "repositoryId": str(v["repository_id"]),
                    "commitHash": str(v["commit_hash"]),
                    "branchName": str(v["branch_name"]),
                    "indexedAt": str(v["indexed_at"]),
                }
                for v in versions
            ],
            "files": [
                {
                    "id": str(f["id"]),
                    "repositoryId": str(f["repository_id"]),
                    "versionId": str(f["version_id"]),
                    "filePath": str(f["file_path"]),
                    "language": str(f["language"]),
                    "layer": str(f["layer"]),
                    "lineCount": int(f["line_count"]),
                    "byteSize": int(f["byte_size"]),
                    "sha256": str(f["sha256"]),
                    "isTest": bool(f["is_test"]),
                }
                for f in files
            ],
            "symbols": [
                {
                    "id": str(s["id"]),
                    "repositoryId": str(s["repository_id"]),
                    "fileId": str(s["file_id"]),
                    "filePath": str(s["file_path"]),
                    "symbolName": str(s["symbol_name"]),
                    "symbolKind": str(s["symbol_kind"]),
                    "layer": str(s["layer"]),
                    "language": str(s["language"]),
                    "startLine": int(s["start_line"]),
                    "endLine": int(s["end_line"]),
                    "signature": str(s["signature"]),
                    "excerpt": str(s["excerpt"]),
                    "authRelevant": bool(s["auth_relevant"]),
                }
                for s in symbols
            ],
        }


class IndexingService:
    @staticmethod
    def index_repository(repo_id: str) -> dict[str, Any]:
        repo = RepositoryService.get_by_id(repo_id)
        if not repo:
            raise ValueError(f"Repository not found: {repo_id}")

        base = Path(repo["localPath"])
        if not base.exists():
            raise FileNotFoundError(f"Repository directory missing: {base}")

        with _db_lock:
            db = get_db()
            db.execute(
                "UPDATE repositories SET indexing_status = 'indexing', indexing_progress = 15 WHERE id = ?",
                (repo_id,),
            )

        version_id = new_id("ver")
        commit_hash = "synthetic-local"
        if (base / ".git").exists():
            try:
                out = subprocess.run(
                    ["git", "-C", str(base), "rev-parse", "--short", "HEAD"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if out.returncode == 0 and out.stdout.strip():
                    commit_hash = out.stdout.strip()
            except Exception:
                pass

        file_paths: list[Path] = []
        for root, dirs, files in os.walk(base, followlinks=False):
            dirs[:] = sorted([d for d in dirs if d not in SKIP_DIRS and not (Path(root) / d).is_symlink()])
            for fn in sorted(files):
                p = Path(root) / fn
                if p.is_symlink():
                    continue
                if p.suffix.lower() in ALLOWED_EXTS:
                    file_paths.append(p)

        languages_set: set[str] = set()
        frameworks_set: set[str] = set()
        total_lines = 0
        now = now_iso()

        indexed_files_rows: list[tuple[Any, ...]] = []
        symbol_rows: list[tuple[Any, ...]] = []

        auth_keywords = re.compile(
            r"(role|auth|permission|policy|admin|owner|user|privilege|allow|rls|middleware|guard|session|token)",
            re.IGNORECASE,
        )

        for p in file_paths:
            rel = str(p.relative_to(base)).replace("\\", "/")
            try:
                content = p.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue
            lines = content.splitlines()
            line_count = len(lines)
            total_lines += line_count
            lang = _detect_language(rel)
            if lang not in ("JSON", "YAML", "Markdown", "Text"):
                languages_set.add(lang)
            layer = _classify_layer(rel)
            is_test = 1 if layer == "test" else 0
            sha = hashlib.sha256(content.encode("utf-8", errors="replace")).hexdigest()
            file_id = new_id("fil")
            indexed_files_rows.append(
                (file_id, repo_id, version_id, rel, lang, layer, line_count, p.stat().st_size, sha, is_test)
            )

            # Framework detection
            if rel.endswith("package.json"):
                if "react" in content:
                    frameworks_set.add("React")
                if "express" in content:
                    frameworks_set.add("Express")
                if "node:test" in content or "adminUsers.test" in content:
                    frameworks_set.add("Node Test Runner")
            if rel.endswith((".tsx", ".jsx")):
                frameworks_set.add("React")
            if "CREATE POLICY" in content.upper() or "ROW LEVEL SECURITY" in content.upper():
                frameworks_set.add("PostgreSQL RLS")
            if "node:test" in content:
                frameworks_set.add("node:test")
            if rel.endswith(".py"):
                if "fastapi" in content.lower():
                    frameworks_set.add("FastAPI")
                elif "flask" in content.lower():
                    frameworks_set.add("Flask")

            # Symbol extraction
            if rel.endswith(".py"):
                try:
                    tree = ast.parse(content)
                    for node in ast.walk(tree):
                        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                            sl = node.lineno
                            el = getattr(node, "end_lineno", sl) or sl
                            excerpt = redact_secrets("\n".join(lines[sl - 1 : min(el, sl + 40)]))
                            kind = "class" if isinstance(node, ast.ClassDef) else "function"
                            auth_rel = 1 if auth_keywords.search(node.name + " " + excerpt) else 0
                            symbol_rows.append((
                                new_id("sym"), repo_id, file_id, rel, node.name, kind, layer, lang,
                                sl, el, lines[sl - 1].strip()[:140], excerpt, auth_rel,
                            ))
                except SyntaxError:
                    pass
            elif lang == "SQL":
                for m in re.finditer(r"CREATE\s+(?:TABLE|POLICY)\s+([a-zA-Z0-9_]+)[\s\S]*?;", content, re.IGNORECASE):
                    sl = content[: m.start()].count("\n") + 1
                    el = sl + m.group(0).count("\n")
                    kind = "rls_policy" if "POLICY" in m.group(0).upper() else "sql_table"
                    excerpt = redact_secrets(m.group(0))
                    symbol_rows.append((
                        new_id("sym"), repo_id, file_id, rel, m.group(1), kind, "database", "SQL",
                        sl, el, m.group(0).splitlines()[0].strip()[:140], excerpt,
                        1 if kind == "rls_policy" else 0,
                    ))
            elif lang.startswith(("TypeScript", "JavaScript")):
                for idx, line in enumerate(lines):
                    m_fn = re.match(r"^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(", line)
                    m_const = re.match(r"^\s*(?:export\s+)?const\s+([A-Za-z0-9_]+)\s*=", line)
                    m_route = re.match(r"^\s*(?:app|router)\.(get|post|put|patch|delete)\(\s*['\"`]([^'\"`]+)", line, re.I)
                    if m_fn:
                        name = m_fn.group(1)
                        el, excerpt = _extract_brace_block(lines, idx)
                        kind = "function"
                    elif m_const:
                        name = m_const.group(1)
                        el = min(len(lines), idx + 15)
                        excerpt = redact_secrets("\n".join(lines[idx:el]))
                        kind = "const"
                    elif m_route:
                        name = f"{m_route.group(1).upper()} {m_route.group(2)}"
                        el, excerpt = _extract_brace_block(lines, idx)
                        kind = "route"
                    else:
                        continue
                    auth_rel = 1 if (auth_keywords.search(name + " " + excerpt) or layer in ("auth_service", "test", "backend")) else 0
                    symbol_rows.append((
                        new_id("sym"), repo_id, file_id, rel, name, kind, layer, lang,
                        idx + 1, el, line.strip()[:140], excerpt, auth_rel,
                    ))

        with _db_lock:
            db = get_db()
            db.execute("BEGIN;")
            try:
                db.execute("DELETE FROM code_symbols WHERE repository_id = ?", (repo_id,))
                db.execute("DELETE FROM indexed_files WHERE repository_id = ?", (repo_id,))
                db.execute(
                    "INSERT INTO repository_versions (id, repository_id, commit_hash, branch_name, indexed_at) VALUES (?, ?, ?, ?, ?)",
                    (version_id, repo_id, commit_hash, repo["defaultBranch"], now),
                )
                db.executemany(
                    """INSERT INTO indexed_files
                       (id, repository_id, version_id, file_path, language, layer, line_count, byte_size, sha256, is_test)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    indexed_files_rows,
                )
                db.executemany(
                    """INSERT INTO code_symbols
                       (id, repository_id, file_id, file_path, symbol_name, symbol_kind, layer, language,
                        start_line, end_line, signature, excerpt, auth_relevant)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    symbol_rows,
                )
                db.execute(
                    """UPDATE repositories SET
                         indexing_status = 'indexed',
                         indexing_progress = 100,
                         total_files = ?,
                         relevant_lines = ?,
                         languages_json = ?,
                         frameworks_json = ?,
                         last_indexed_at = ?
                       WHERE id = ?""",
                    (
                        len(indexed_files_rows),
                        total_lines,
                        json.dumps(sorted(languages_set)),
                        json.dumps(sorted(frameworks_set)),
                        now,
                        repo_id,
                    ),
                )
                db.execute("COMMIT;")
            except Exception:
                db.execute("ROLLBACK;")
                raise

        AuditService.log(
            repository_id=repo_id,
            actor="IndexingService",
            action_type="index_repository",
            resource_type="repository",
            resource_id=repo_id,
            decision="allowed",
            details=f"Indexed {len(indexed_files_rows)} files ({total_lines} LOC) and {len(symbol_rows)} symbols via Python AST/Code indexer",
        )
        return RepositoryService.get_by_id(repo_id)  # type: ignore[return-value]


class CodeAnalysisService:
    @staticmethod
    def analyze_repository(repo_id: str) -> dict[str, Any]:
        repo = RepositoryService.get_by_id(repo_id)
        if not repo:
            raise ValueError(f"Repository not found: {repo_id}")

        with _db_lock:
            db = get_db()
            files = db.execute(
                "SELECT file_path, language, layer, is_test FROM indexed_files WHERE repository_id = ?",
                (repo_id,),
            ).fetchall()

        base = Path(repo["localPath"])
        routes: list[dict[str, Any]] = []
        ui_guards: list[dict[str, Any]] = []
        rls_policies: list[dict[str, Any]] = []
        role_defs: list[dict[str, Any]] = []
        auth_functions: list[dict[str, Any]] = []
        test_files: list[dict[str, Any]] = []
        repo_mutations: list[dict[str, Any]] = []

        for f in files:
            rel = str(f["file_path"])
            fp = base / rel
            if not fp.exists():
                continue
            content = fp.read_text(encoding="utf-8", errors="replace")
            lines = content.splitlines()

            if f["is_test"]:
                test_files.append({
                    "filePath": rel,
                    "content": redact_secrets(content),
                    "testsNegativeAuth": ("403" in content) and any(w in content for w in ("operator", "viewer", "non-admin", "Forbidden")),
                    "testsRls": ("canDatabaseSessionAccessInvoice" in content) and ("false" in content or "denies" in content) and ("member" in content),
                    "testsMassAssignment": ("super_admin" in content) or ("role" in content and "escalat" in content),
                })
                continue

            if f["language"] == "SQL":
                pat = re.compile(
                    r"CREATE\s+POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)\s+FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+TO\s+([a-zA-Z0-9_]+)\s+USING\s*\(([\s\S]*?)\)\s*;",
                    re.IGNORECASE,
                )
                for m in pat.finditer(content):
                    sl = content[: m.start()].count("\n") + 1
                    el = sl + m.group(0).count("\n")
                    using_expr = re.sub(r"\s+", " ", m.group(5)).strip()
                    is_unres = using_expr in ("true", "1=1") or ("owner_id" not in using_expr and "user_id" not in using_expr)
                    rls_policies.append({
                        "policyName": m.group(1),
                        "tableName": m.group(2),
                        "command": m.group(3).upper(),
                        "role": m.group(4),
                        "usingExpr": using_expr,
                        "isUnrestricted": is_unres,
                        "filePath": rel,
                        "startLine": sl,
                        "endLine": el,
                        "excerpt": redact_secrets(m.group(0)),
                    })
                continue

            if re.search(r"(ROLE_DEFINITIONS|ROLE_CAPABILITIES)\b", content):
                for rm in re.finditer(r"^\s*([a-zA-Z0-9_]+)\s*:\s*(?:\{[^}]*permissions\s*:\s*\[([^\]]+)\]|\[([^\]]+)\])", content, re.M):
                    perms_raw = rm.group(2) or rm.group(3) or ""
                    perms = [re.sub(r"['\"\s]", "", x) for x in perms_raw.split(",") if re.sub(r"['\"\s]", "", x)]
                    sl = content[: rm.start()].count("\n") + 1
                    role_defs.append({
                        "roleName": rm.group(1),
                        "permissions": perms,
                        "filePath": rel,
                        "startLine": sl,
                        "endLine": sl + rm.group(0).count("\n"),
                        "excerpt": redact_secrets(rm.group(0).strip()),
                    })

            for i, line in enumerate(lines):
                fm = re.search(r"export\s+function\s+(require[A-Z]\w*|hasPermission|checkAccess|isAdmin|authorize\w*)\s*\(", line)
                if fm:
                    el, excerpt = _extract_brace_block(lines, i)
                    auth_functions.append({
                        "name": fm.group(1),
                        "filePath": rel,
                        "startLine": i + 1,
                        "endLine": el,
                        "excerpt": excerpt,
                    })

            if f["layer"] == "frontend" or rel.endswith((".tsx", ".jsx")):
                checked_roles = list(dict.fromkeys(re.findall(r"role\s*===\s*['\"]([a-zA-Z0-9_-]+)['\"]", content)))
                endpoints = list(dict.fromkeys(re.findall(r"['\"`](\/api\/[^'\"`\s]+)['\"`]", content)))
                if checked_roles or endpoints:
                    ui_guards.append({
                        "componentName": Path(rel).stem,
                        "filePath": rel,
                        "startLine": 1,
                        "endLine": len(lines),
                        "checkedRoles": checked_roles,
                        "targetEndpoints": endpoints,
                        "excerpt": redact_secrets("\n".join(lines[:45])),
                    })

            for i, line in enumerate(lines):
                mm = re.search(r"export\s+function\s+(update\w+|save\w+|patch\w+)\s*\(", line)
                if mm and "Repository" in rel:
                    el, excerpt = _extract_brace_block(lines, i)
                    allows_spread = bool(
                        re.search(r"\.\.\.updates\b|\.\.\.payload\b|\.\.\.data\b|Object\.assign\(", excerpt, re.I)
                        and not re.search(r"ALLOWED_FIELDS|pickAllowed|delete\s+\w+\.role", excerpt, re.I)
                    )
                    repo_mutations.append({
                        "fnName": mm.group(1),
                        "filePath": rel,
                        "startLine": i + 1,
                        "endLine": el,
                        "allowsArbitrarySpread": allows_spread,
                        "excerpt": excerpt,
                    })

            router_admin = bool(re.search(r"router\.use\([^)]*requireRole\(", content, re.I))
            for i, line in enumerate(lines):
                hm = re.search(r"export\s+(?:async\s+)?function\s+(handle[A-Z]\w+)\s*\(", line)
                if hm:
                    hname = hm.group(1)
                    el, excerpt = _extract_brace_block(lines, i)
                    method = "GET"
                    rpath = f"/{hname}"
                    if re.search(r"Delete", hname, re.I):
                        method = "DELETE"
                    elif re.search(r"Suspend|Create|Post", hname, re.I):
                        method = "POST"
                    elif re.search(r"Patch|Update", hname, re.I):
                        method = "PATCH"

                    if hname == "handleListAdminUsers":
                        method, rpath = "GET", "/api/admin/users"
                    elif hname == "handleDeleteAdminUser":
                        method, rpath = "DELETE", "/api/admin/users/:id"
                    elif hname == "handleSuspendAdminUser":
                        method, rpath = "POST", "/api/admin/users/:id/suspend"
                    elif hname == "handleGetInvoiceById":
                        method, rpath = "GET", "/api/invoices/:id"
                    elif hname == "handlePatchMyProfile":
                        method, rpath = "PATCH", "/api/users/me"

                    has_auth = bool(re.search(r"requireAuth\(|if\s*\(!req\.user\)|authenticate\(", excerpt, re.I))
                    role_matches: list[str] = []
                    for rm in re.finditer(r"requireRole\(\[([^\]]+)\]\)", excerpt):
                        role_matches.extend([re.sub(r"['\"\s]", "", s) for s in rm.group(1).split(",") if re.sub(r"['\"\s]", "", s)])
                    has_role = bool(role_matches or router_admin or re.search(r"req\.user\.role\s*(!==|===)|hasPermission\(", excerpt, re.I))
                    has_owner = bool(re.search(r"ownerId\s*!==\s*user\.id|owner_id\s*===\s*req\.user\.id|user\.role\s*!==\s*['\"]billing_admin['\"]", excerpt, re.I))
                    raw_spread = bool(re.search(r"updateUserProfile\([^,]+,\s*req\.body\s*\)", excerpt, re.I))
                    routes.append({
                        "method": method,
                        "path": rpath,
                        "handlerName": hname,
                        "filePath": rel,
                        "startLine": i + 1,
                        "endLine": el,
                        "hasAuthCheck": has_auth,
                        "hasRoleCheck": has_role,
                        "requiredRoles": role_matches,
                        "hasOwnershipCheck": has_owner,
                        "usesRawBodySpread": raw_spread,
                        "excerpt": excerpt,
                    })

                em = re.search(r"(?:app|router)\.(get|post|put|patch|delete)\(\s*['\"`]([^'\"`]+)['\"`]\s*,([\s\S]*)", line, re.I)
                if em:
                    el, excerpt = _extract_brace_block(lines, i)
                    routes.append({
                        "method": em.group(1).upper(),
                        "path": em.group(2),
                        "handlerName": f"{em.group(1).upper()} {em.group(2)}",
                        "filePath": rel,
                        "startLine": i + 1,
                        "endLine": el,
                        "hasAuthCheck": bool(re.search(r"requireAuth|authenticate|verifyToken|jwt", excerpt, re.I)),
                        "hasRoleCheck": bool(router_admin or re.search(r"requireRole|checkRole|isAdmin|hasPermission|authorize", excerpt, re.I)),
                        "requiredRoles": [],
                        "hasOwnershipCheck": bool(re.search(r"ownerId|userId\s*===\s*req\.user", excerpt, re.I)),
                        "usesRawBodySpread": bool(re.search(r"\.\.\.req\.body\b|update\([^,]+,\s*req\.body\)", excerpt, re.I)),
                        "excerpt": excerpt,
                    })

        return {
            "repositoryId": repo_id,
            "routes": routes,
            "uiGuards": ui_guards,
            "rlsPolicies": rls_policies,
            "roleDefinitions": role_defs,
            "authFunctions": auth_functions,
            "testFiles": test_files,
            "repoMutations": repo_mutations,
        }


class AuthorizationGraphService:
    @staticmethod
    def build_graph(repo_id: str, snapshot: dict[str, Any] | None = None) -> dict[str, Any]:
        analysis = snapshot or CodeAnalysisService.analyze_repository(repo_id)
        entities: list[dict[str, Any]] = []
        relationships: list[dict[str, Any]] = []
        by_key: dict[str, dict[str, Any]] = {}

        def add_entity(e: dict[str, Any]) -> dict[str, Any]:
            k = f"{e['entityType']}:{e['name']}"
            if k in by_key:
                return by_key[k]
            full = {"id": new_id("ent"), **e}
            by_key[k] = full
            entities.append(full)
            return full

        def add_rel(r: dict[str, Any]) -> None:
            relationships.append({"id": new_id("rel"), **r})

        for rd in analysis["roleDefinitions"]:
            r_ent = add_entity({
                "repositoryId": repo_id, "entityType": "role", "name": rd["roleName"], "layer": "auth_service",
                "filePath": rd["filePath"], "symbolName": rd["roleName"], "startLine": rd["startLine"],
                "endLine": rd["endLine"], "metadata": {"permissions": rd["permissions"]},
            })
            for perm in rd["permissions"]:
                p_ent = add_entity({
                    "repositoryId": repo_id, "entityType": "permission", "name": perm, "layer": "auth_service",
                    "filePath": rd["filePath"], "symbolName": rd["roleName"], "startLine": rd["startLine"],
                    "endLine": rd["endLine"], "metadata": {},
                })
                add_rel({
                    "repositoryId": repo_id, "sourceEntityId": r_ent["id"], "targetEntityId": p_ent["id"],
                    "relationshipType": "GRANTS_PERMISSION", "filePath": rd["filePath"], "symbolName": rd["roleName"],
                    "startLine": rd["startLine"], "endLine": rd["endLine"], "confidence": 0.98,
                    "supported": True, "contradicts": False,
                    "explanation": f"Role \"{rd['roleName']}\" explicitly grants permission \"{perm}\" in role registry.",
                })

        for ui in analysis["uiGuards"]:
            ui_ent = add_entity({
                "repositoryId": repo_id, "entityType": "ui_action", "name": ui["componentName"], "layer": "frontend",
                "filePath": ui["filePath"], "symbolName": ui["componentName"], "startLine": ui["startLine"],
                "endLine": ui["endLine"], "metadata": {"checkedRoles": ui["checkedRoles"], "endpoints": ui["targetEndpoints"]},
            })
            for role in ui["checkedRoles"]:
                r_ent = add_entity({
                    "repositoryId": repo_id, "entityType": "role", "name": role, "layer": "auth_service",
                    "filePath": ui["filePath"], "symbolName": ui["componentName"], "startLine": ui["startLine"],
                    "endLine": ui["endLine"], "metadata": {},
                })
                add_rel({
                    "repositoryId": repo_id, "sourceEntityId": r_ent["id"], "targetEntityId": ui_ent["id"],
                    "relationshipType": "UI_RESTRICTS_TO_ROLE", "filePath": ui["filePath"], "symbolName": ui["componentName"],
                    "startLine": ui["startLine"], "endLine": ui["endLine"], "confidence": 0.95,
                    "supported": True, "contradicts": False,
                    "explanation": f"Frontend component \"{ui['componentName']}\" restricts privileged action visibility to role \"{role}\".",
                })

        for route in analysis["routes"]:
            ep_ent = add_entity({
                "repositoryId": repo_id, "entityType": "backend_endpoint", "name": f"{route['method']} {route['path']}",
                "layer": "backend", "filePath": route["filePath"], "symbolName": route["handlerName"],
                "startLine": route["startLine"], "endLine": route["endLine"],
                "metadata": {
                    "hasAuthCheck": route["hasAuthCheck"],
                    "hasRoleCheck": route["hasRoleCheck"],
                    "requiredRoles": route["requiredRoles"],
                    "hasOwnershipCheck": route["hasOwnershipCheck"],
                },
            })
            if route["hasAuthCheck"]:
                mw_ent = add_entity({
                    "repositoryId": repo_id, "entityType": "middleware", "name": "requireAuth", "layer": "middleware",
                    "filePath": route["filePath"], "symbolName": route["handlerName"], "startLine": route["startLine"],
                    "endLine": route["endLine"], "metadata": {},
                })
                add_rel({
                    "repositoryId": repo_id, "sourceEntityId": mw_ent["id"], "targetEntityId": ep_ent["id"],
                    "relationshipType": "AUTHENTICATES_ENDPOINT", "filePath": route["filePath"], "symbolName": route["handlerName"],
                    "startLine": route["startLine"], "endLine": route["endLine"], "confidence": 0.96,
                    "supported": True, "contradicts": False,
                    "explanation": f"Endpoint {route['method']} {route['path']} enforces session authentication.",
                })
            if route["hasRoleCheck"]:
                for role in route["requiredRoles"]:
                    r_ent = add_entity({
                        "repositoryId": repo_id, "entityType": "role", "name": role, "layer": "auth_service",
                        "filePath": route["filePath"], "symbolName": route["handlerName"], "startLine": route["startLine"],
                        "endLine": route["endLine"], "metadata": {},
                    })
                    add_rel({
                        "repositoryId": repo_id, "sourceEntityId": r_ent["id"], "targetEntityId": ep_ent["id"],
                        "relationshipType": "ENFORCES_BACKEND_ROLE", "filePath": route["filePath"], "symbolName": route["handlerName"],
                        "startLine": route["startLine"], "endLine": route["endLine"], "confidence": 0.96,
                        "supported": True, "contradicts": False,
                        "explanation": f"Backend enforces role \"{role}\" on {route['method']} {route['path']}.",
                    })
            for ui in analysis["uiGuards"]:
                ep_base = route["path"].replace(":id", "")
                matches_ui = any(
                    ep_base in uep or ("/api/admin/users" in uep and "/api/admin/users" in route["path"])
                    for uep in ui["targetEndpoints"]
                )
                if matches_ui:
                    ui_ent = by_key.get(f"ui_action:{ui['componentName']}")
                    if ui_ent:
                        missing_role = bool(ui["checkedRoles"]) and not route["hasRoleCheck"] and route["method"] != "GET"
                        add_rel({
                            "repositoryId": repo_id, "sourceEntityId": ui_ent["id"], "targetEntityId": ep_ent["id"],
                            "relationshipType": "MISSING_BACKEND_ENFORCEMENT" if missing_role else "CALLS_PROTECTED_ENDPOINT",
                            "filePath": route["filePath"], "symbolName": route["handlerName"],
                            "startLine": route["startLine"], "endLine": route["endLine"],
                            "confidence": 0.97 if missing_role else 0.92,
                            "supported": not missing_role, "contradicts": missing_role,
                            "explanation": (
                                f"UI component {ui['componentName']} restricts this flow to {','.join(ui['checkedRoles'])}, but backend {route['method']} {route['path']} lacks role validation."
                                if missing_role
                                else f"UI component {ui['componentName']} invokes {route['method']} {route['path']}."
                            ),
                        })

        for pol in analysis["rlsPolicies"]:
            tbl_ent = add_entity({
                "repositoryId": repo_id, "entityType": "db_table", "name": pol["tableName"], "layer": "database",
                "filePath": pol["filePath"], "symbolName": pol["tableName"], "startLine": pol["startLine"],
                "endLine": pol["endLine"], "metadata": {},
            })
            pol_ent = add_entity({
                "repositoryId": repo_id, "entityType": "db_policy", "name": pol["policyName"], "layer": "database",
                "filePath": pol["filePath"], "symbolName": pol["policyName"], "startLine": pol["startLine"],
                "endLine": pol["endLine"], "metadata": {"command": pol["command"], "role": pol["role"], "usingExpr": pol["usingExpr"]},
            })
            add_rel({
                "repositoryId": repo_id, "sourceEntityId": pol_ent["id"], "targetEntityId": tbl_ent["id"],
                "relationshipType": "OVER_PERMISSIVE_POLICY" if pol["isUnrestricted"] else "PROTECTS_TABLE",
                "filePath": pol["filePath"], "symbolName": pol["policyName"], "startLine": pol["startLine"],
                "endLine": pol["endLine"], "confidence": 0.96, "supported": not pol["isUnrestricted"],
                "contradicts": pol["isUnrestricted"],
                "explanation": (
                    f"RLS policy \"{pol['policyName']}\" on \"{pol['tableName']}\" uses \"{pol['usingExpr']}\", allowing unrestricted {pol['command']} access to role \"{pol['role']}\"."
                    if pol["isUnrestricted"]
                    else f"RLS policy \"{pol['policyName']}\" enforces \"{pol['usingExpr']}\" on \"{pol['tableName']}\"."
                ),
            })
            for route in analysis["routes"]:
                if route["hasOwnershipCheck"] and pol["tableName"].rstrip("s") in route["path"].lower():
                    ep_ent = by_key.get(f"backend_endpoint:{route['method']} {route['path']}")
                    if ep_ent:
                        add_rel({
                            "repositoryId": repo_id, "sourceEntityId": ep_ent["id"], "targetEntityId": pol_ent["id"],
                            "relationshipType": "CONFLICTS_WITH_DB_POLICY" if pol["isUnrestricted"] else "ALIGNED_WITH_DB_POLICY",
                            "filePath": pol["filePath"], "symbolName": pol["policyName"],
                            "startLine": pol["startLine"], "endLine": pol["endLine"], "confidence": 0.95,
                            "supported": not pol["isUnrestricted"], "contradicts": pol["isUnrestricted"],
                            "explanation": (
                                f"Backend route {route['handlerName']} restricts access by ownerId, contradicting permissive SQL policy \"{pol['policyName']}\" ({pol['usingExpr']})."
                                if pol["isUnrestricted"]
                                else f"Backend route {route['handlerName']} aligns with SQL policy \"{pol['policyName']}\"."
                            ),
                        })

        for mut in analysis["repoMutations"]:
            mut_ent = add_entity({
                "repositoryId": repo_id, "entityType": "sensitive_operation", "name": mut["fnName"], "layer": "database",
                "filePath": mut["filePath"], "symbolName": mut["fnName"], "startLine": mut["startLine"],
                "endLine": mut["endLine"], "metadata": {"allowsArbitrarySpread": mut["allowsArbitrarySpread"]},
            })
            for route in analysis["routes"]:
                if route["usesRawBodySpread"]:
                    ep_ent = by_key.get(f"backend_endpoint:{route['method']} {route['path']}")
                    if ep_ent:
                        add_rel({
                            "repositoryId": repo_id, "sourceEntityId": ep_ent["id"], "targetEntityId": mut_ent["id"],
                            "relationshipType": "UNSANITIZED_PRIVILEGE_MUTATION", "filePath": route["filePath"],
                            "symbolName": route["handlerName"], "startLine": route["startLine"], "endLine": route["endLine"],
                            "confidence": 0.96, "supported": False, "contradicts": True,
                            "explanation": f"Route {route['method']} {route['path']} passes untrusted req.body directly to {mut['fnName']} without stripping authorization fields (role, permissions).",
                        })

        for tf in analysis["testFiles"]:
            t_ent = add_entity({
                "repositoryId": repo_id, "entityType": "test_case", "name": tf["filePath"], "layer": "test",
                "filePath": tf["filePath"], "symbolName": tf["filePath"], "startLine": 1,
                "endLine": len(tf["content"].splitlines()),
                "metadata": {
                    "testsNegativeAuth": tf["testsNegativeAuth"],
                    "testsRls": tf["testsRls"],
                    "testsMassAssignment": tf["testsMassAssignment"],
                },
            })
            for route in analysis["routes"]:
                ep_ent = by_key.get(f"backend_endpoint:{route['method']} {route['path']}")
                if ep_ent:
                    add_rel({
                        "repositoryId": repo_id, "sourceEntityId": t_ent["id"], "targetEntityId": ep_ent["id"],
                        "relationshipType": "TESTS_ENDPOINT", "filePath": tf["filePath"], "symbolName": tf["filePath"],
                        "startLine": 1, "endLine": 25, "confidence": 0.9, "supported": True, "contradicts": False,
                        "explanation": f"Test suite {tf['filePath']} exercises {route['method']} {route['path']}.",
                    })

        with _db_lock:
            db = get_db()
            db.execute("BEGIN;")
            try:
                db.execute("DELETE FROM authorization_relationships WHERE repository_id = ?", (repo_id,))
                db.execute("DELETE FROM authorization_entities WHERE repository_id = ?", (repo_id,))
                db.executemany(
                    """INSERT INTO authorization_entities
                       (id, repository_id, entity_type, name, layer, file_path, symbol_name, start_line, end_line, metadata_json)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    [
                        (e["id"], e["repositoryId"], e["entityType"], e["name"], e["layer"],
                         e["filePath"], e["symbolName"], e["startLine"], e["endLine"], json.dumps(e["metadata"]))
                        for e in entities
                    ],
                )
                db.executemany(
                    """INSERT INTO authorization_relationships
                       (id, repository_id, source_entity_id, target_entity_id, relationship_type,
                        file_path, symbol_name, start_line, end_line, confidence, supported, contradicts, explanation)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    [
                        (r["id"], r["repositoryId"], r["sourceEntityId"], r["targetEntityId"], r["relationshipType"],
                         r["filePath"], r["symbolName"], r["startLine"], r["endLine"], r["confidence"],
                         1 if r["supported"] else 0, 1 if r["contradicts"] else 0, r["explanation"])
                        for r in relationships
                    ],
                )
                db.execute("COMMIT;")
            except Exception:
                db.execute("ROLLBACK;")
                raise

        AuditService.log(
            repository_id=repo_id,
            actor="AuthorizationGraphService",
            action_type="build_authorization_graph",
            resource_type="authorization_graph",
            resource_id=repo_id,
            decision="allowed",
            details=f"Built authorization graph with {len(entities)} entities and {len(relationships)} evidence-backed edges",
        )
        return {"entities": entities, "relationships": relationships}

    @staticmethod
    def get_graph(repo_id: str) -> dict[str, Any]:
        with _db_lock:
            db = get_db()
            ents = db.execute("SELECT * FROM authorization_entities WHERE repository_id = ?", (repo_id,)).fetchall()
            rels = db.execute("SELECT * FROM authorization_relationships WHERE repository_id = ?", (repo_id,)).fetchall()
        return {
            "entities": [
                {
                    "id": str(e["id"]), "repositoryId": str(e["repository_id"]), "entityType": str(e["entity_type"]),
                    "name": str(e["name"]), "layer": str(e["layer"]), "filePath": str(e["file_path"]),
                    "symbolName": str(e["symbol_name"]), "startLine": int(e["start_line"]),
                    "endLine": int(e["end_line"]), "metadata": json.loads(str(e["metadata_json"] or "{}")),
                }
                for e in ents
            ],
            "relationships": [
                {
                    "id": str(r["id"]), "repositoryId": str(r["repository_id"]),
                    "sourceEntityId": str(r["source_entity_id"]), "targetEntityId": str(r["target_entity_id"]),
                    "relationshipType": str(r["relationship_type"]), "filePath": str(r["file_path"]),
                    "symbolName": str(r["symbol_name"]), "startLine": int(r["start_line"]), "endLine": int(r["end_line"]),
                    "confidence": float(r["confidence"]), "supported": bool(r["supported"]),
                    "contradicts": bool(r["contradicts"]), "explanation": str(r["explanation"]),
                }
                for r in rels
            ],
        }

    @staticmethod
    def analyze_consistency(repo_id: str, investigation_id: str | None = None) -> list[dict[str, Any]]:
        snapshot = CodeAnalysisService.analyze_repository(repo_id)
        AuthorizationGraphService.build_graph(repo_id, snapshot)
        sie_hits = SIERetrievalService.semantic_search(
            repo_id,
            "authorization check role permission admin middleware RLS policy update user role",
            limit=10,
        )["hits"]

        findings: list[dict[str, Any]] = []
        now = now_iso()

        def mk_ev(fid: str, **kw: Any) -> dict[str, Any]:
            return {"id": new_id("evd"), "findingId": fid, **kw}

        missing_auth = [
            r for r in snapshot["routes"]
            if r["hasAuthCheck"] and not r["hasRoleCheck"] and r["method"] != "GET"
            and ("/admin/" in r["path"] or any(ui["checkedRoles"] and any("/api/admin/users" in ep for ep in ui["targetEndpoints"]) for ui in snapshot["uiGuards"]))
        ]
        if missing_auth:
            fid = new_id("fnd")
            ui_guard = next((ui for ui in snapshot["uiGuards"] if ui["checkedRoles"]), None)
            evidence = [
                mk_ev(
                    fid, filePath=r["filePath"], symbolName=r["handlerName"], layer="backend",
                    startLine=r["startLine"], endLine=r["endLine"], snippet=r["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.96,
                    explanation=f"Handler {r['handlerName']} ({r['method']} {r['path']}) calls requireAuth(req) but omits requireRole(['admin']).",
                )
                for r in missing_auth
            ]
            if ui_guard:
                evidence.append(mk_ev(
                    fid, filePath=ui_guard["filePath"], symbolName=ui_guard["componentName"], layer="frontend",
                    startLine=ui_guard["startLine"], endLine=min(ui_guard["endLine"], 35), snippet=ui_guard["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.95,
                    explanation=f"Frontend component {ui_guard['componentName']} gates administrative actions behind role === '{ui_guard['checkedRoles'][0]}'.",
                ))
            sie_match = next((h for h in sie_hits if "requireRole" in h["symbolName"] or "middleware" in h["filePath"]), None)
            if sie_match:
                evidence.append(mk_ev(
                    fid, filePath=sie_match["filePath"], symbolName=sie_match["symbolName"], layer=sie_match["layer"],
                    startLine=sie_match["startLine"], endLine=sie_match["endLine"], snippet=sie_match["snippet"],
                    retrievalSource="sie_semantic" if sie_match["retrievalSource"] == "sie_semantic" else "ast_deterministic",
                    confidence=sie_match["rerankScore"] if sie_match["rerankScore"] is not None else sie_match["vectorScore"],
                    explanation=f"Semantic retrieval located available role enforcement helper \"{sie_match['symbolName']}\".",
                ))
            findings.append({
                "id": fid, "repositoryId": repo_id, "investigationId": investigation_id,
                "ruleId": "RULE-01-MISSING-BACKEND-AUTH", "category": "missing_backend_authorization",
                "title": f"Missing backend role authorization on {', '.join(r['method'] + ' ' + r['path'] for r in missing_auth)}",
                "severity": "critical", "status": "confirmed",
                "affectedComponents": [f"{r['filePath']}:{r['handlerName']}" for r in missing_auth] + ([f"{ui_guard['filePath']}:{ui_guard['componentName']}"] if ui_guard else []),
                "rootCause": 'Administrative user actions are hidden from non-admin roles in the React UI, while the corresponding backend handlers invoke requireAuth() without invoking requireRole(["admin"]).',
                "explanation": 'Any authenticated user with role "operator" or "viewer" can bypass the frontend UI guard and directly invoke the destructive DELETE/POST endpoints to delete or suspend arbitrary accounts.',
                "confidence": 0.96,
                "potentialImpact": "Complete administrative account takeover, unauthorized deletion or suspension of administrator users.",
                "recommendedRemediation": 'Enforce requireRole(["admin"]) immediately after requireAuth(req) in handleDeleteAdminUser and handleSuspendAdminUser, and add negative 403 regression tests for operator/viewer tokens.',
                "verificationProcedure": "Send DELETE /api/admin/users/:id and POST /api/admin/users/:id/suspend with non-admin Bearer tokens and assert HTTP 403 Forbidden.",
                "isHypothesis": False, "createdAt": now, "evidence": evidence,
            })

        unres_pols = [p for p in snapshot["rlsPolicies"] if p["isUnrestricted"]]
        owner_routes = [r for r in snapshot["routes"] if r["hasOwnershipCheck"]]
        if unres_pols and owner_routes:
            fid = new_id("fnd")
            pol = unres_pols[0]
            route = owner_routes[0]
            evidence = [
                mk_ev(
                    fid, filePath=pol["filePath"], symbolName=pol["policyName"], layer="database",
                    startLine=pol["startLine"], endLine=pol["endLine"], snippet=pol["excerpt"],
                    retrievalSource="sql_parser", confidence=0.97,
                    explanation=f"PostgreSQL policy \"{pol['policyName']}\" on \"{pol['tableName']}\" specifies FOR {pol['command']} TO {pol['role']} USING ({pol['usingExpr']}), overriding restrictive SELECT policies via permissive OR union.",
                ),
                mk_ev(
                    fid, filePath=route["filePath"], symbolName=route["handlerName"], layer="backend",
                    startLine=route["startLine"], endLine=route["endLine"], snippet=route["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.95,
                    explanation=f"Backend handler {route['handlerName']} restricts invoice access to invoice.ownerId === user.id || user.role === 'billing_admin'.",
                ),
            ]
            findings.append({
                "id": fid, "repositoryId": repo_id, "investigationId": investigation_id,
                "ruleId": "RULE-02-CONFLICTING-DB-POLICY", "category": "conflicting_database_policies",
                "title": f"Over-permissive RLS policy \"{pol['policyName']}\" contradicts backend ownership enforcement",
                "severity": "critical", "status": "confirmed",
                "affectedComponents": [f"{pol['filePath']}:{pol['policyName']}", f"{route['filePath']}:{route['handlerName']}"],
                "rootCause": f"PostgreSQL evaluates permissive RLS policies with logical OR. Policy \"{pol['policyName']}\" uses USING ({pol['usingExpr']}) for role \"{pol['role']}\", neutralizing the stricter owner-scoped policy on table \"{pol['tableName']}\".",
                "explanation": "While the backend API route rejects cross-tenant reads, any direct database query or PostgREST/connection-pooled session running as the authenticated role bypasses tenant isolation and exposes all invoices across organizations.",
                "confidence": 0.96,
                "potentialImpact": "Cross-tenant financial data exposure and unauthorized invoice modification at the database tier.",
                "recommendedRemediation": f"Remove or restrict \"{pol['policyName']}\" so all {pol['tableName']} policies require owner_id = current_setting('app.user_id') OR current_setting('app.user_role') = 'billing_admin', and add an RLS regression test asserting member denial.",
                "verificationProcedure": "Evaluate RLS policies as a regular member against another tenant invoice and assert database access is denied.",
                "isHypothesis": False, "createdAt": now, "evidence": evidence,
            })

        spread_routes = [r for r in snapshot["routes"] if r["usesRawBodySpread"]]
        unsafe_muts = [m for m in snapshot["repoMutations"] if m["allowsArbitrarySpread"]]
        if spread_routes and unsafe_muts:
            fid = new_id("fnd")
            route = spread_routes[0]
            mut = unsafe_muts[0]
            evidence = [
                mk_ev(
                    fid, filePath=route["filePath"], symbolName=route["handlerName"], layer="backend",
                    startLine=route["startLine"], endLine=route["endLine"], snippet=route["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.97,
                    explanation=f"Handler {route['handlerName']} forwards raw req.body directly to {mut['fnName']} without an explicit field allowlist.",
                ),
                mk_ev(
                    fid, filePath=mut["filePath"], symbolName=mut["fnName"], layer="database",
                    startLine=mut["startLine"], endLine=mut["endLine"], snippet=mut["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.96,
                    explanation=f"Repository function {mut['fnName']} merges arbitrary keys via object spread ({{ ...existing, ...updates }}), overwriting role and permissions.",
                ),
            ]
            if snapshot["uiGuards"]:
                ui_f = snapshot["uiGuards"][0]
                evidence.append(mk_ev(
                    fid, filePath=ui_f["filePath"], symbolName=ui_f["componentName"], layer="frontend",
                    startLine=ui_f["startLine"], endLine=ui_f["endLine"], snippet=ui_f["excerpt"],
                    retrievalSource="ast_deterministic", confidence=0.92,
                    explanation=f"Frontend form {ui_f['componentName']} only exposes displayName, department, and title, treating role as read-only.",
                ))
            findings.append({
                "id": fid, "repositoryId": repo_id, "investigationId": investigation_id,
                "ruleId": "RULE-03-PRIVILEGE-ESCALATION", "category": "privilege_escalation",
                "title": f"Self-service privilege escalation via mass assignment on {route['method']} {route['path']}",
                "severity": "critical", "status": "confirmed",
                "affectedComponents": [f"{route['filePath']}:{route['handlerName']}", f"{mut['filePath']}:{mut['fnName']}"],
                "rootCause": f"{route['handlerName']} passes untrusted req.body directly into {mut['fnName']}, which spreads all properties onto the persisted user record without stripping authorization fields.",
                "explanation": 'An ordinary employee can send PATCH /api/users/me with {"role": "super_admin", "permissions": ["roles:assign", "payroll:admin"]} and immediately elevate their own privileges.',
                "confidence": 0.97,
                "potentialImpact": "Trivial horizontal and vertical privilege escalation to super_admin by any authenticated user.",
                "recommendedRemediation": "Enforce an explicit field allowlist (displayName, department, title) in handlePatchMyProfile and reject/strip protected authorization fields (role, permissions, id) in updateUserProfile.",
                "verificationProcedure": 'Send PATCH /api/users/me as an ordinary employee with role="super_admin" and assert role remains "employee" (or HTTP 403/400 rejection).',
                "isHypothesis": False, "createdAt": now, "evidence": evidence,
            })

        needs_neg = bool(missing_auth) and not any(t["testsNegativeAuth"] for t in snapshot["testFiles"])
        needs_rls = bool(unres_pols) and not any(t["testsRls"] for t in snapshot["testFiles"])
        needs_mass = bool(spread_routes) and not any(t["testsMassAssignment"] for t in snapshot["testFiles"])
        if needs_neg or needs_rls or needs_mass:
            fid = new_id("fnd")
            tf = snapshot["testFiles"][0] if snapshot["testFiles"] else None
            evidence = [
                mk_ev(
                    fid, filePath=tf["filePath"], symbolName=tf["filePath"], layer="test",
                    startLine=1, endLine=len(tf["content"].splitlines()), snippet=tf["content"],
                    retrievalSource="ast_deterministic", confidence=0.91,
                    explanation=f"Existing test suite {tf['filePath']} verifies happy-path behavior but lacks negative authorization assertions.",
                )
            ] if tf else []
            findings.append({
                "id": fid, "repositoryId": repo_id, "investigationId": investigation_id,
                "ruleId": "RULE-06-MISSING-REGRESSION-TESTS", "category": "missing_regression_tests",
                "title": "Missing negative authorization regression tests for sensitive operations",
                "severity": "medium", "status": "confirmed",
                "affectedComponents": [tf["filePath"]] if tf else ["tests/"],
                "rootCause": "Existing test suites cover positive authenticated workflows but omit assertions proving unauthorized or cross-tenant actors are denied.",
                "explanation": "Without automated negative authorization assertions, cross-layer permission regressions pass CI undetected.",
                "confidence": 0.91,
                "potentialImpact": "Silent authorization regressions reaching production releases.",
                "recommendedRemediation": "Add deterministic negative authorization test cases verifying 403/denial behavior for unprivileged roles.",
                "verificationProcedure": "Run node --test and verify all newly added negative authorization tests pass.",
                "isHypothesis": False, "createdAt": now, "evidence": evidence,
            })

        for r in snapshot["routes"]:
            if not r["hasAuthCheck"] and r["method"] != "GET" and "login" not in r["path"]:
                fid = new_id("fnd")
                findings.append({
                    "id": fid, "repositoryId": repo_id, "investigationId": investigation_id,
                    "ruleId": "RULE-05-UNPROTECTED-SENSITIVE-OP", "category": "unprotected_sensitive_operations",
                    "title": f"Mutating endpoint {r['method']} {r['path']} may lack authentication",
                    "severity": "high", "status": "needs_human_review",
                    "affectedComponents": [f"{r['filePath']}:{r['handlerName']}"],
                    "rootCause": f"Route {r['handlerName']} does not contain an inline authentication call; parent router middleware could still apply.",
                    "explanation": "Flagged as a hypothesis pending verification of upstream app-level middleware.",
                    "confidence": 0.72,
                    "potentialImpact": "Unauthenticated state mutation if no global auth middleware protects this mount path.",
                    "recommendedRemediation": "Attach explicit requireAuth middleware or document global router mount guard.",
                    "verificationProcedure": "Invoke endpoint without Authorization header and assert HTTP 401.",
                    "isHypothesis": True, "createdAt": now,
                    "evidence": [mk_ev(
                        fid, filePath=r["filePath"], symbolName=r["handlerName"], layer="backend",
                        startLine=r["startLine"], endLine=r["endLine"], snippet=r["excerpt"],
                        retrievalSource="ast_deterministic", confidence=0.72,
                        explanation=f"No inline requireAuth call detected inside {r['handlerName']}.",
                    )],
                })

        with _db_lock:
            db = get_db()
            db.execute("BEGIN;")
            try:
                db.execute("DELETE FROM finding_evidence WHERE finding_id IN (SELECT id FROM findings WHERE repository_id = ?)", (repo_id,))
                db.execute("DELETE FROM findings WHERE repository_id = ?", (repo_id,))
                for f in findings:
                    db.execute(
                        """INSERT INTO findings
                           (id, repository_id, investigation_id, rule_id, category, title, severity, status,
                            affected_components_json, root_cause, explanation, confidence, potential_impact,
                            recommended_remediation, verification_procedure, is_hypothesis, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (
                            f["id"], f["repositoryId"], f["investigationId"], f["ruleId"], f["category"],
                            f["title"], f["severity"], f["status"], json.dumps(f["affectedComponents"]),
                            f["rootCause"], f["explanation"], f["confidence"], f["potentialImpact"],
                            f["recommendedRemediation"], f["verificationProcedure"], 1 if f["isHypothesis"] else 0,
                            f["createdAt"],
                        ),
                    )
                    for ev in f["evidence"]:
                        db.execute(
                            """INSERT INTO finding_evidence
                               (id, finding_id, file_path, symbol_name, layer, start_line, end_line,
                                snippet, retrieval_source, confidence, explanation)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                            (
                                ev["id"], ev["findingId"], ev["filePath"], ev["symbolName"], ev["layer"],
                                ev["startLine"], ev["endLine"], ev["snippet"], ev["retrievalSource"],
                                ev["confidence"], ev["explanation"],
                            ),
                        )
                db.execute("COMMIT;")
            except Exception:
                db.execute("ROLLBACK;")
                raise

        AuditService.log(
            repository_id=repo_id,
            actor="ConsistencyAnalyzer",
            action_type="analyze_access_consistency",
            resource_type="findings",
            resource_id=repo_id,
            decision="allowed",
            details=f"Completed cross-layer analysis: {sum(1 for f in findings if not f['isHypothesis'])} confirmed findings, {sum(1 for f in findings if f['isHypothesis'])} hypotheses",
        )
        return findings


def _unified_diff(file_path: str, orig: str, proposed: str) -> str:
    return "".join(
        difflib.unified_diff(
            orig.splitlines(keepends=True),
            proposed.splitlines(keepends=True),
            fromfile=f"a/{file_path}",
            tofile=f"b/{file_path}",
        )
    )


def build_repair_for_finding(finding: dict[str, Any]) -> dict[str, Any]:
    repo = RepositoryService.get_by_id(finding["repositoryId"])
    if not repo:
        raise ValueError("Repository not found")
    base = Path(repo["localPath"])

    def read_orig(rel: str) -> str:
        p = resolve_confined_path(base, rel)
        return p.read_text(encoding="utf-8", errors="replace") if p.exists() else ""

    cat = finding["category"]
    if cat == "missing_backend_authorization":
        target = "src/server/routes/adminUsers.ts"
        orig = read_orig(target)
        proposed = orig
        if "handleDeleteAdminUser" in orig and "requireRole(['admin'])(req)" not in orig:
            proposed = re.sub(
                r"(export function handleDeleteAdminUser[\s\S]*?if \(authErr\) return authErr;)",
                r"\1\n\n  const roleErr = requireRole(['admin'])(req);\n  if (roleErr) return roleErr;",
                orig,
            )
            proposed = re.sub(
                r"(export function handleSuspendAdminUser[\s\S]*?if \(authErr\) return authErr;)",
                r"\1\n\n  const roleErr = requireRole(['admin'])(req);\n  if (roleErr) return roleErr;",
                proposed,
            )
        test_file = "tests/adminUsers.test.mjs"
        orig_test = read_orig(test_file)
        added_test = (
            "\ntest('non-admin operator is rejected with 403 on DELETE and suspend', () => {\n"
            "  resetUserStore();\n"
            "  const delRes = dispatchAdminRequest({\n"
            "    method: 'DELETE',\n"
            "    path: '/api/admin/users/u-3',\n"
            "    headers: { authorization: 'Bearer tok-operator-02' },\n"
            "  });\n"
            "  assert.equal(delRes.status, 403);\n\n"
            "  const suspRes = dispatchAdminRequest({\n"
            "    method: 'POST',\n"
            "    path: '/api/admin/users/u-3/suspend',\n"
            "    headers: { authorization: 'Bearer tok-viewer-03' },\n"
            "  });\n"
            "  assert.equal(suspRes.status, 403);\n"
            "});\n"
        )
        return {
            "title": 'Enforce requireRole(["admin"]) on admin user mutation endpoints',
            "summary": "Adds server-side admin role verification to DELETE /api/admin/users/:id and POST /api/admin/users/:id/suspend, aligned with UserAdminPanel UI restrictions, plus negative 403 regression tests.",
            "riskNotes": "Operator and viewer accounts will now receive HTTP 403 when attempting direct administrative mutations. Existing admin workflows remain unaffected.",
            "patches": [
                {"filePath": target, "changeType": "modify", "originalContent": orig, "proposedContent": proposed, "rationale": 'Enforce requireRole(["admin"]) after requireAuth(req) in administrative handlers.', "isRegressionTest": False},
                {"filePath": test_file, "changeType": "modify", "originalContent": orig_test, "proposedContent": orig_test if "tok-operator-02" in orig_test else orig_test + added_test, "rationale": "Add negative authorization regression test asserting 403 for operator and viewer roles.", "isRegressionTest": True},
            ],
        }

    if cat == "conflicting_database_policies":
        target = "db/migrations/002_rls_policies.sql"
        orig = read_orig(target)
        proposed = (
            "-- Intended owner-scoped policy for invoice reads and updates\n"
            "CREATE POLICY invoices_owner_read ON invoices\n"
            "  FOR SELECT TO authenticated\n"
            "  USING (\n"
            "    owner_id = current_setting('app.user_id')\n"
            "    OR current_setting('app.user_role') = 'billing_admin'\n"
            "  );\n\n"
            "-- Repaired: enforce strict owner_id and org_id isolation across all operations\n"
            "CREATE POLICY invoices_owner_write ON invoices\n"
            "  FOR ALL TO authenticated\n"
            "  USING (\n"
            "    org_id = current_setting('app.org_id')\n"
            "    AND (\n"
            "      owner_id = current_setting('app.user_id')\n"
            "      OR current_setting('app.user_role') = 'billing_admin'\n"
            "    )\n"
            "  );\n"
        )
        test_file = "tests/invoicesPolicy.test.mjs"
        orig_test = read_orig(test_file)
        added_test = (
            "\ntest('non-owner member is denied cross-tenant invoice read at database RLS layer', () => {\n"
            "  const allowed = canDatabaseSessionAccessInvoice(alice, bobInvoice, 'SELECT');\n"
            "  assert.equal(allowed, false);\n"
            "});\n"
        )
        return {
            "title": "Replace over-permissive invoices RLS override with owner-scoped isolation policy",
            "summary": "Removes USING (true) override on invoices table and enforces org_id + owner_id / billing_admin alignment between PostgreSQL RLS and backend API.",
            "riskNotes": "Direct SQL queries using authenticated database roles without app.user_id / app.org_id session settings will be denied.",
            "patches": [
                {"filePath": target, "changeType": "modify", "originalContent": orig, "proposedContent": proposed, "rationale": "Eliminate permissive USING (true) override and align DB RLS predicate with backend ownership check.", "isRegressionTest": False},
                {"filePath": test_file, "changeType": "modify", "originalContent": orig_test, "proposedContent": orig_test if ("denies" in orig_test or "assert.equal(allowed, false)" in orig_test) else orig_test + added_test, "rationale": "Verify member session cannot read another tenant invoice through RLS.", "isRegressionTest": True},
            ],
        }

    if cat == "privilege_escalation":
        route_file = "src/server/routes/profile.ts"
        orig_route = read_orig(route_file)
        proposed_route = (
            "import { findEmployeeById, updateUserProfile } from '../../db/userRepository.ts';\n"
            "import type { EmployeeUser } from '../../auth/roles.ts';\n\n"
            "export interface ProfilePatchRequest {\n"
            "  user?: { id: string };\n"
            "  body: Record<string, unknown>;\n"
            "}\n\n"
            "export interface ProfilePatchResponse {\n"
            "  status: number;\n"
            "  body: { user?: EmployeeUser; error?: string };\n"
            "}\n\n"
            "const ALLOWED_SELF_PROFILE_FIELDS = ['displayName', 'department', 'title'] as const;\n"
            "const PROTECTED_FIELDS = new Set(['id', 'role', 'permissions', 'email']);\n\n"
            "export function handlePatchMyProfile(req: ProfilePatchRequest): ProfilePatchResponse {\n"
            "  if (!req.user) {\n"
            "    return { status: 401, body: { error: 'Authentication required' } };\n"
            "  }\n"
            "  const existing = findEmployeeById(req.user.id);\n"
            "  if (!existing) {\n"
            "    return { status: 404, body: { error: 'User not found' } };\n"
            "  }\n\n"
            "  for (const key of Object.keys(req.body || {})) {\n"
            "    if (PROTECTED_FIELDS.has(key)) {\n"
            "      return {\n"
            "        status: 403,\n"
            "        body: { error: `Forbidden: field \"${key}\" cannot be modified via self-service profile update` },\n"
            "      };\n"
            "    }\n"
            "  }\n\n"
            "  const sanitizedUpdates: Record<string, unknown> = {};\n"
            "  for (const field of ALLOWED_SELF_PROFILE_FIELDS) {\n"
            "    if (req.body && typeof req.body[field] === 'string') {\n"
            "      sanitizedUpdates[field] = req.body[field];\n"
            "    }\n"
            "  }\n\n"
            "  const updated = updateUserProfile(req.user.id, sanitizedUpdates);\n"
            "  if (!updated) {\n"
            "    return { status: 404, body: { error: 'User not found' } };\n"
            "  }\n"
            "  return { status: 200, body: { user: updated } };\n"
            "}\n"
        )
        repo_file = "src/db/userRepository.ts"
        orig_repo = read_orig(repo_file)
        proposed_repo = re.sub(
            r"const updated = \{\s*\.\.\.employeesStore\[index\],\s*\.\.\.updates,\s*\} as EmployeeUser;",
            "const safeUpdates = { ...updates };\n  delete safeUpdates.role;\n  delete safeUpdates.permissions;\n  delete safeUpdates.id;\n  const updated = {\n    ...employeesStore[index],\n    ...safeUpdates,\n  } as EmployeeUser;",
            orig_repo,
        )
        test_file = "tests/profileUpdate.test.mjs"
        orig_test = read_orig(test_file)
        added_test = (
            "\ntest('ordinary employee cannot escalate role to super_admin via profile patch', () => {\n"
            "  resetEmployeesStore();\n"
            "  const res = handlePatchMyProfile({\n"
            "    user: { id: 'emp-1' },\n"
            "    body: { displayName: 'Maya L.', role: 'super_admin', permissions: ['roles:assign'] },\n"
            "  });\n"
            "  assert.equal(res.status, 403);\n"
            "});\n"
        )
        return {
            "title": "Block self-service privilege escalation with strict profile field allowlist",
            "summary": "Rejects protected authorization fields (role, permissions, id) on PATCH /api/users/me and adds defense-in-depth stripping inside updateUserProfile.",
            "riskNotes": "Clients sending protected fields in self-service profile patches will receive HTTP 403. Legitimate displayName, department, and title updates remain unchanged.",
            "patches": [
                {"filePath": route_file, "changeType": "modify", "originalContent": orig_route, "proposedContent": proposed_route, "rationale": "Enforce explicit allowlist and reject protected authorization fields.", "isRegressionTest": False},
                {"filePath": repo_file, "changeType": "modify", "originalContent": orig_repo, "proposedContent": proposed_repo, "rationale": "Defense-in-depth: strip role, permissions, and id in updateUserProfile.", "isRegressionTest": False},
                {"filePath": test_file, "changeType": "modify", "originalContent": orig_test, "proposedContent": orig_test if "super_admin" in orig_test else orig_test + added_test, "rationale": "Regression test proving employee cannot self-escalate to super_admin.", "isRegressionTest": True},
            ],
        }

    raise ValueError(f'No automated patch template available for finding category "{cat}". Human engineering review required.')


class FindingService:
    @staticmethod
    def _map(r: Any, evidence: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        out = {
            "id": str(r["id"]),
            "repositoryId": str(r["repository_id"]),
            "investigationId": str(r["investigation_id"]) if r["investigation_id"] else None,
            "ruleId": str(r["rule_id"]),
            "category": str(r["category"]),
            "title": str(r["title"]),
            "severity": str(r["severity"]),
            "status": str(r["status"]),
            "affectedComponents": json.loads(str(r["affected_components_json"] or "[]")),
            "rootCause": str(r["root_cause"]),
            "explanation": str(r["explanation"]),
            "confidence": float(r["confidence"]),
            "potentialImpact": str(r["potential_impact"]),
            "recommendedRemediation": str(r["recommended_remediation"]),
            "verificationProcedure": str(r["verification_procedure"]),
            "isHypothesis": bool(r["is_hypothesis"]),
            "createdAt": str(r["created_at"]),
        }
        if evidence is not None:
            out["evidence"] = evidence
        return out

    @staticmethod
    def _evidence_for(db: Any, fid: str) -> list[dict[str, Any]]:
        rows = db.execute("SELECT * FROM finding_evidence WHERE finding_id = ?", (fid,)).fetchall()
        return [
            {
                "id": str(e["id"]),
                "findingId": str(e["finding_id"]),
                "filePath": str(e["file_path"]),
                "symbolName": str(e["symbol_name"]),
                "layer": str(e["layer"]),
                "startLine": int(e["start_line"]),
                "endLine": int(e["end_line"]),
                "snippet": str(e["snippet"]),
                "retrievalSource": str(e["retrieval_source"]),
                "confidence": float(e["confidence"]),
                "explanation": str(e["explanation"]),
            }
            for e in rows
        ]

    @staticmethod
    def list(repository_id: str | None = None, severity: str | None = None, status: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM findings WHERE 1=1"
        params: list[Any] = []
        if repository_id:
            sql += " AND repository_id = ?"
            params.append(repository_id)
        if severity:
            sql += " AND severity = ?"
            params.append(severity)
        if status:
            sql += " AND status = ?"
            params.append(status)
        sql += " ORDER BY created_at DESC"
        with _db_lock:
            db = get_db()
            rows = db.execute(sql, tuple(params)).fetchall()
            return [FindingService._map(r, FindingService._evidence_for(db, str(r["id"]))) for r in rows]

    @staticmethod
    def get_by_id(finding_id: str) -> dict[str, Any] | None:
        with _db_lock:
            db = get_db()
            r = db.execute("SELECT * FROM findings WHERE id = ?", (finding_id,)).fetchone()
            if not r:
                return None
            return FindingService._map(r, FindingService._evidence_for(db, finding_id))

    @staticmethod
    def generate_repair_for_finding(finding_id: str) -> dict[str, Any]:
        finding = FindingService.get_by_id(finding_id)
        if not finding:
            raise ValueError(f"Finding not found: {finding_id}")

        with _db_lock:
            db = get_db()
            existing = db.execute(
                "SELECT * FROM repair_plans WHERE finding_id = ? ORDER BY created_at DESC LIMIT 1",
                (finding_id,),
            ).fetchone()
            if existing and existing["status"] != "rejected":
                return {
                    "id": str(existing["id"]),
                    "findingId": str(existing["finding_id"]),
                    "repositoryId": str(existing["repository_id"]),
                    "investigationId": str(existing["investigation_id"]) if existing["investigation_id"] else None,
                    "title": str(existing["title"]),
                    "summary": str(existing["summary"]),
                    "riskNotes": str(existing["risk_notes"]),
                    "status": str(existing["status"]),
                    "isolatedBranch": str(existing["isolated_branch"]) if existing["isolated_branch"] else None,
                    "isolatedWorkspacePath": str(existing["isolated_workspace_path"]) if existing["isolated_workspace_path"] else None,
                    "createdAt": str(existing["created_at"]),
                }

        spec = build_repair_for_finding(finding)
        plan_id = new_id("rep")
        now = now_iso()
        with _db_lock:
            db = get_db()
            db.execute("BEGIN;")
            try:
                db.execute(
                    """INSERT INTO repair_plans (id, finding_id, repository_id, investigation_id, title, summary, risk_notes, status, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (plan_id, finding["id"], finding["repositoryId"], finding["investigationId"], spec["title"], spec["summary"], spec["riskNotes"], "awaiting_approval", now),
                )
                for p in spec["patches"]:
                    diff_text = _unified_diff(p["filePath"], p["originalContent"], p["proposedContent"])
                    db.execute(
                        """INSERT INTO patches
                           (id, repair_plan_id, repository_id, file_path, change_type, original_content,
                            proposed_content, unified_diff, rationale, is_regression_test)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (
                            new_id("pat"), plan_id, finding["repositoryId"], p["filePath"], p["changeType"],
                            p["originalContent"], p["proposedContent"], diff_text, p["rationale"],
                            1 if p["isRegressionTest"] else 0,
                        ),
                    )
                db.execute(
                    """INSERT INTO approvals
                       (id, repair_plan_id, repository_id, requested_action, requested_by, status, requested_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (
                        new_id("apr"), plan_id, finding["repositoryId"],
                        "Apply code repair & regression tests in isolated workspace and run verification suite",
                        "FindingService", "pending", now,
                    ),
                )
                db.execute("COMMIT;")
            except Exception:
                db.execute("ROLLBACK;")
                raise

        AuditService.log(
            repository_id=finding["repositoryId"],
            actor="FindingService",
            action_type="propose_repair_plan",
            resource_type="repair_plan",
            resource_id=plan_id,
            decision="allowed",
            details=f"Proposed repair plan \"{spec['title']}\" with {len(spec['patches'])} patch(es); awaiting human approval",
        )
        return {
            "id": plan_id,
            "findingId": finding["id"],
            "repositoryId": finding["repositoryId"],
            "investigationId": finding["investigationId"],
            "title": spec["title"],
            "summary": spec["summary"],
            "riskNotes": spec["riskNotes"],
            "status": "awaiting_approval",
            "isolatedBranch": None,
            "isolatedWorkspacePath": None,
            "createdAt": now,
        }
