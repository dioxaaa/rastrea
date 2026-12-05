# RASTREA Architecture

## Primary Python 3.11 Backend (`python_backend/`)

- **`server.py`**: Zero-dependency `ThreadingHTTPServer` serving all `/api/*` REST & SSE endpoints plus static `dist/` PWA bundles for offline local execution (`python3 -m python_backend.server --port 3000`).
- **`db.py`**: SQLite persistence (`.rastrea/rastrea.db`) with versioned migrations across all 18 core authorization/audit tables plus `sie_embeddings` and `benchmark_runs`.
- **`sie_client.py`**: Integrates **Superlinked Inference Engine (SIE)** against `https://api.superlinked.com` using **`BAAI/bge-m3`** dense vector encoding and **`BAAI/bge-reranker-v2-m3`** cross-encoder reranking with `SIE_API_KEY` validation and deterministic cosine local fallback when offline.
- **`analyzer.py`**: Handles HTTPS Git clones (SSRF-validated), ZIP uploads (Zip-Slip confined), AST/SQL/Python symbol indexing, cross-layer entity & relationship graph construction, and deterministic consistency rule evaluation (`RULE-01` through `RULE-06`).
- **`agent_and_repair.py`**: Orchestrates **19 controlled engineering tools** powered by multi-layer **Superlinked SIE** semantic retrieval (`superlinked-sie-bge-m3` / `superlinked-sie-local-adapter`), generates non-destructive patches + negative regression tests, isolates repairs in `.rastrea/isolated/<repairPlanId>`, executes `node --test` verification, and runs the 3-fixture empirical benchmark suite.
- **`safety.py`**: Enforces `PermissionGuard`, `AuditService`, secret redaction, SSRF host checks, and path traversal confinement (`/tmp/rastrea-sandbox`).

## Persistence Schema

Versioned SQLite migrations create all 18 core tables (`organizations`, `users`, `repositories`, `repository_versions`, `indexed_files`, `code_symbols`, `authorization_entities`, `authorization_relationships`, `investigations`, `investigation_steps`, `tool_executions`, `findings`, `finding_evidence`, `repair_plans`, `patches`, `approvals`, `verification_runs`, `audit_logs`) plus `sie_embeddings` and `benchmark_runs`.

## API Endpoints

Full interactive API index available at `GET /api/docs`.
