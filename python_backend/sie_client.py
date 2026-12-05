from __future__ import annotations

import json
import math
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .db import _db_lock, get_db, new_id, now_iso
from .safety import AuditService, redact_secrets

ENCODE_MODEL = "BAAI/bge-m3"
SCORE_MODEL = "Qwen/Qwen3-Reranker-0.6B"
LOCAL_EMBEDDING_DIM = 96

_last_health_check: dict[str, Any] | None = None


def validate_sie_api_key(raw_key: str | None) -> dict[str, Any]:
    key = (raw_key or "").strip()
    if not key or key == "MY_SIE_API_KEY":
        return {"configured": False, "valid": False, "trimmed": "", "error": None}
    if "\u2026" in key or "..." in key:
        return {
            "configured": True,
            "valid": False,
            "trimmed": key,
            "error": 'SIE_API_KEY contains a masked/truncated ellipsis ("…" or "..."). Replace SIE_API_KEY in Settings -> Secrets with your full unmasked sk-sie-... key from Superlinked.',
        }
    if any(ord(ch) < 32 or ord(ch) > 126 for ch in key):
        return {
            "configured": True,
            "valid": False,
            "trimmed": key,
            "error": "SIE_API_KEY contains invalid whitespace or non-ASCII characters. Paste only the ASCII key characters into Settings -> Secrets.",
        }
    return {"configured": True, "valid": True, "trimmed": key, "error": None}


def _build_local_vector(text: str) -> list[float]:
    vec = [0.0] * LOCAL_EMBEDDING_DIM
    normalized = re.sub(r"[^a-z0-9_]+", " ", text.lower())
    tokens = [t for t in normalized.split() if t]
    for tok in tokens:
        h = 2166136261
        for ch in tok:
            h ^= ord(ch)
            h = (h * 16777619) & 0xFFFFFFFF
        vec[h % LOCAL_EMBEDDING_DIM] += 1.0
        for i in range(len(tok) - 2):
            tri = tok[i : i + 3]
            th = 2166136261
            for ch in tri:
                th ^= ord(ch)
                th = (th * 16777619) & 0xFFFFFFFF
            vec[th % LOCAL_EMBEDDING_DIM] += 0.35
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def _cosine(a: list[float], b: list[float]) -> float:
    n = min(len(a), len(b))
    dot = sum(a[i] * b[i] for i in range(n))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(x * x for x in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def _validate_sie_base_url(base_url: str) -> str | None:
    parsed = urllib.parse.urlparse(base_url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme == "https" and host:
        return None
    if parsed.scheme == "http" and host in ("localhost", "127.0.0.1", "::1"):
        return None
    return "SIE_BASE_URL must use HTTPS (except localhost) before transmitting SIE_API_KEY."


def _sie_post(base_url: str, endpoint: str, api_key: str, payload: dict[str, Any], timeout: float = 12.0) -> Any:
    url_err = _validate_sie_base_url(base_url)
    if url_err:
        raise ValueError(url_err)
    url = base_url.rstrip("/") + endpoint
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "rastrea-python-sie/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _encode_endpoint(model: str) -> str:
    return f"/v1/encode/{urllib.parse.quote(model, safe='')}"


def _score_endpoint(model: str) -> str:
    return f"/v1/score/{urllib.parse.quote(model, safe='')}"


def _extract_embeddings(res: Any) -> list[list[float]]:
    if not isinstance(res, dict):
        return []
    raw_items = res.get("items") or res.get("results") or res.get("data") or []
    vectors: list[list[float]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        dense = item.get("dense")
        if isinstance(dense, dict) and isinstance(dense.get("values"), list):
            emb = dense["values"]
        else:
            emb = item.get("embedding") or item.get("vector") or []
        vectors.append([float(x) for x in emb])
    return vectors


class SIERetrievalService:
    @staticmethod
    def get_vector_stats() -> dict[str, int]:
        with _db_lock:
            db = get_db()
            live = db.execute("SELECT COUNT(*) as c FROM sie_embeddings WHERE retrieval_source = 'sie_semantic'").fetchone()["c"]
            fb = db.execute("SELECT COUNT(*) as c FROM sie_embeddings WHERE retrieval_source != 'sie_semantic'").fetchone()["c"]
            synced = db.execute("SELECT COUNT(DISTINCT repository_id) as c FROM sie_embeddings WHERE retrieval_source = 'sie_semantic'").fetchone()["c"]
            total = db.execute("SELECT COUNT(*) as c FROM repositories").fetchone()["c"]
            return {
                "liveSieVectors": int(live),
                "fallbackVectors": int(fb),
                "repositoriesSynced": int(synced),
                "totalRepositories": int(total),
            }

    @staticmethod
    def check_health(force: bool = False) -> dict[str, Any]:
        global _last_health_check
        base_url = os.environ.get("SIE_BASE_URL", "https://api.superlinked.com").strip() or "https://api.superlinked.com"
        validation = validate_sie_api_key(os.environ.get("SIE_API_KEY"))

        if (
            not force
            and _last_health_check is not None
            and _last_health_check.get("configured") == validation["configured"]
        ):
            return {**_last_health_check, "vectorStats": SIERetrievalService.get_vector_stats()}

        if not validation["configured"] or not validation["valid"]:
            status = {
                "configured": validation["configured"],
                "reachable": False,
                "baseUrl": base_url,
                "mode": "local_fallback",
                "encodeModel": ENCODE_MODEL,
                "scoreModel": SCORE_MODEL,
                "lastError": validation["error"] or "SIE_API_KEY is not configured in environment.",
                "checkedAt": now_iso(),
                "vectorStats": SIERetrievalService.get_vector_stats(),
            }
            _last_health_check = status
            return status

        try:
            res = _sie_post(
                base_url,
                _encode_endpoint(ENCODE_MODEL),
                validation["trimmed"],
                {
                    "items": [{"text": "requireRole admin authorization check"}],
                    "params": {"output_types": ["dense"]},
                },
                timeout=10.0,
            )
            vectors = _extract_embeddings(res)
            ok = bool(vectors and len(vectors[0]) > 0)
            status = {
                "configured": True,
                "reachable": ok,
                "baseUrl": base_url,
                "mode": "live_sie" if ok else "local_fallback",
                "encodeModel": ENCODE_MODEL,
                "scoreModel": SCORE_MODEL,
                "lastError": None if ok else "SIE encode endpoint returned empty embeddings.",
                "checkedAt": now_iso(),
                "vectorStats": SIERetrievalService.get_vector_stats(),
            }
            _last_health_check = status
            return status
        except Exception as err:
            status = {
                "configured": True,
                "reachable": False,
                "baseUrl": base_url,
                "mode": "local_fallback",
                "encodeModel": ENCODE_MODEL,
                "scoreModel": SCORE_MODEL,
                "lastError": redact_secrets(str(err)),
                "checkedAt": now_iso(),
                "vectorStats": SIERetrievalService.get_vector_stats(),
            }
            _last_health_check = status
            return status

    @staticmethod
    def index_repository_symbols(repository_id: str) -> dict[str, Any]:
        with _db_lock:
            db = get_db()
            rows = db.execute(
                """SELECT id, file_path, symbol_name, symbol_kind, layer, language, signature, excerpt
                   FROM code_symbols WHERE repository_id = ?""",
                (repository_id,),
            ).fetchall()

        if not rows:
            return {"indexedCount": 0, "mode": "local_fallback", "error": None}

        docs = [
            f"[{r['layer']}] [{r['language']}] {r['file_path']} :: {r['symbol_name']} ({r['symbol_kind']})\n{r['signature']}\n{r['excerpt'][:600]}"
            for r in rows
        ]

        base_url = os.environ.get("SIE_BASE_URL", "https://api.superlinked.com").strip() or "https://api.superlinked.com"
        validation = validate_sie_api_key(os.environ.get("SIE_API_KEY"))

        mode = "local_fallback"
        error_msg: str | None = validation["error"]
        vectors: list[list[float]] = []

        if validation["configured"] and validation["valid"]:
            try:
                batch_size = 24
                for i in range(0, len(docs), batch_size):
                    chunk = [{"text": d} for d in docs[i : i + batch_size]]
                    res = _sie_post(
                        base_url,
                        _encode_endpoint(ENCODE_MODEL),
                        validation["trimmed"],
                        {"items": chunk, "params": {"output_types": ["dense"]}},
                        timeout=15.0,
                    )
                    vectors.extend(_extract_embeddings(res))
                if len(vectors) == len(docs) and all(len(v) > 0 for v in vectors):
                    mode = "live_sie"
                else:
                    vectors = []
                    error_msg = "SIE encode length mismatch; reverted to local fallback."
            except Exception as err:
                vectors = []
                error_msg = redact_secrets(str(err))

        if not vectors:
            vectors = [_build_local_vector(d) for d in docs]

        now = now_iso()
        retrieval_source = "sie_semantic" if mode == "live_sie" else "local_fallback"
        model_name = ENCODE_MODEL if mode == "live_sie" else "local-hashed-cosine-v1"

        with _db_lock:
            db = get_db()
            db.execute("DELETE FROM sie_embeddings WHERE repository_id = ?", (repository_id,))
            for r, doc, vec in zip(rows, docs, vectors):
                db.execute(
                    """INSERT INTO sie_embeddings
                       (id, repository_id, symbol_id, file_path, symbol_name, layer, language,
                        document_text, model_name, retrieval_source, vector_json, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        new_id("emb"),
                        repository_id,
                        r["id"],
                        r["file_path"],
                        r["symbol_name"],
                        r["layer"],
                        r["language"],
                        doc,
                        model_name,
                        retrieval_source,
                        json.dumps(vec),
                        now,
                    ),
                )
            db.execute("UPDATE repositories SET sie_indexed_count = ? WHERE id = ?", (len(rows), repository_id))

        AuditService.log(
            repository_id=repository_id,
            actor="SIERetrievalService",
            action_type="sie_index_symbols",
            resource_type="sie_index",
            resource_id=repository_id,
            decision="allowed",
            details=f"Indexed {len(rows)} symbols via {mode}" + (f" (fallback reason: {error_msg})" if error_msg else ""),
        )
        return {"indexedCount": len(rows), "mode": mode, "error": error_msg}

    @staticmethod
    def sync_all_repositories_to_live_sie(force_all: bool = False) -> dict[str, Any]:
        health = SIERetrievalService.check_health(True)
        if health["mode"] != "live_sie":
            return {
                "repositoriesSynced": 0,
                "vectorsIndexed": 0,
                "mode": "local_fallback",
                "error": health["lastError"],
            }
        with _db_lock:
            db = get_db()
            repos = db.execute("SELECT id FROM repositories WHERE indexing_status = 'indexed'").fetchall()
        synced = 0
        total_vec = 0
        last_err = None
        for r in repos:
            rid = str(r["id"])
            if not force_all:
                with _db_lock:
                    db = get_db()
                    fb_cnt = db.execute(
                        "SELECT COUNT(*) as c FROM sie_embeddings WHERE repository_id = ? AND retrieval_source != 'sie_semantic'",
                        (rid,),
                    ).fetchone()["c"]
                    if fb_cnt == 0:
                        continue
            res = SIERetrievalService.index_repository_symbols(rid)
            if res["mode"] == "live_sie":
                synced += 1
                total_vec += res["indexedCount"]
            else:
                last_err = res["error"]
        return {
            "repositoriesSynced": synced,
            "vectorsIndexed": total_vec,
            "mode": "live_sie" if synced > 0 else health["mode"],
            "error": last_err,
        }

    @staticmethod
    def semantic_search(
        repository_id: str,
        query: str,
        *,
        layer: str | None = None,
        language: str | None = None,
        limit: int = 8,
    ) -> dict[str, Any]:
        with _db_lock:
            db = get_db()
            sql = """
                SELECT e.symbol_id, e.repository_id, e.file_path, e.symbol_name, e.layer,
                       e.language, e.document_text, e.retrieval_source, e.vector_json,
                       s.start_line, s.end_line, s.excerpt
                FROM sie_embeddings e
                JOIN code_symbols s ON s.id = e.symbol_id
                WHERE e.repository_id = ?
            """
            params: list[Any] = [repository_id]
            if layer:
                sql += " AND e.layer = ?"
                params.append(layer)
            if language:
                sql += " AND e.language = ?"
                params.append(language)
            rows = db.execute(sql, tuple(params)).fetchall()

        if not rows:
            return {"hits": [], "mode": "local_fallback", "sieError": None}

        validation = validate_sie_api_key(os.environ.get("SIE_API_KEY"))
        base_url = os.environ.get("SIE_BASE_URL", "https://api.superlinked.com").strip() or "https://api.superlinked.com"

        has_live = any(r["retrieval_source"] == "sie_semantic" for r in rows)
        if not has_live and validation["configured"] and validation["valid"]:
            idx_res = SIERetrievalService.index_repository_symbols(repository_id)
            if idx_res["mode"] == "live_sie":
                return SIERetrievalService.semantic_search(repository_id, query, layer=layer, language=language, limit=limit)

        mode = "local_fallback"
        sie_error = validation["error"]
        query_vec: list[float] | None = None

        if has_live and validation["configured"] and validation["valid"]:
            try:
                res = _sie_post(
                    base_url,
                    _encode_endpoint(ENCODE_MODEL),
                    validation["trimmed"],
                    {"items": [{"text": query}], "params": {"output_types": ["dense"]}},
                    timeout=10.0,
                )
                vecs = _extract_embeddings(res)
                if vecs and vecs[0]:
                    query_vec = vecs[0]
                    mode = "live_sie"
            except Exception as err:
                sie_error = redact_secrets(str(err))
                query_vec = None

        local_q = _build_local_vector(query)
        q_tokens = [t for t in re.split(r"[^a-z0-9_]+", query.lower()) if len(t) > 1]

        scored: list[dict[str, Any]] = []
        for r in rows:
            vec = json.loads(r["vector_json"] or "[]")
            use_live = mode == "live_sie" and r["retrieval_source"] == "sie_semantic" and query_vec and len(vec) == len(query_vec)
            sim = _cosine(query_vec, vec) if use_live else _cosine(local_q, vec if r["retrieval_source"] != "sie_semantic" else _build_local_vector(r["document_text"]))
            hay = f"{r['symbol_name']} {r['file_path']} {r['excerpt']}".lower()
            lexical = sum(0.08 for tok in q_tokens if tok in hay)
            scored.append({
                "row": r,
                "vectorScore": round(float(sim + lexical), 4),
            })

        scored.sort(key=lambda x: x["vectorScore"], reverse=True)
        top = scored[: max(limit * 2, 12)]

        rerank_scores: dict[int, float] = {}
        if mode == "live_sie" and top and validation["valid"]:
            try:
                r_res = _sie_post(
                    base_url,
                    _score_endpoint(SCORE_MODEL),
                    validation["trimmed"],
                    {
                        "query": {"text": query},
                        "items": [{"text": item["row"]["document_text"]} for item in top],
                    },
                    timeout=15.0,
                )
                r_list = r_res.get("scores") or r_res.get("results") or []
                for idx, entry in enumerate(r_list):
                    if isinstance(entry, dict):
                        sc = entry.get("score")
                        m_idx = re.fullmatch(r"item-(\d+)", str(entry.get("item_id", "")))
                        target_idx = int(m_idx.group(1)) if m_idx else idx
                    else:
                        sc = entry
                        target_idx = idx
                    if sc is not None and 0 <= target_idx < len(top):
                        rerank_scores[target_idx] = round(float(sc), 4)
            except Exception as err:
                sie_error = redact_secrets(str(err))

        hits = []
        for idx, item in enumerate(top):
            r = item["row"]
            hits.append({
                "symbolId": str(r["symbol_id"]),
                "repositoryId": str(r["repository_id"]),
                "filePath": str(r["file_path"]),
                "symbolName": str(r["symbol_name"]),
                "layer": str(r["layer"]),
                "language": str(r["language"]),
                "startLine": int(r["start_line"]),
                "endLine": int(r["end_line"]),
                "snippet": str(r["excerpt"]),
                "vectorScore": item["vectorScore"],
                "rerankScore": rerank_scores.get(idx),
                "retrievalSource": "sie_semantic" if mode == "live_sie" else "local_fallback",
            })

        hits.sort(key=lambda h: (h["rerankScore"] if h["rerankScore"] is not None else h["vectorScore"]), reverse=True)
        return {"hits": hits[:limit], "mode": mode, "sieError": sie_error}
