# RASTREA Architecture

## Primary Python 3.11 Backend (`python_backend/`)

- **`server.py`**: Zero-dependency `ThreadingHTTPServer` serving all `/api/*` REST & SSE endpoints plus static `dist/` PWA bundles for offline local execution (`python3 -m python_backend.server --port 3000`).
- **`db.py`**: SQLite persistence (`.rastrea/rastrea.db`) with versioned migrations across all 18 core authorization/audit tables plus `sie_embeddings` and `benchmark_runs`.
- **`sie_client.py`**: Integrates **Superlinked Inference Engine (SIE)** against `https://api.superlinked.com` using **`BAAI/bge-m3`** dense vector encoding and **`BAAI/bge-reranker-v2-m3`** cross-encoder reranking with `SIE_API_KEY` validation and deterministic cosine local fallback when offline.
- **`mcp_integration.py`**: Integrates the official MCP Python SDK for stdio and Streamable HTTP; stores sanitized server metadata and secret references in permission-restricted `.rastrea/mcp_servers.json`, limits tool output, and requires one-time approvals for non-read-only actions.
- **`mcp_server.py`**: Exposes the local RASTREA database to explicitly configured AI clients over stdio with three read-only tools. Responses omit local repository paths and evidence snippets and redact credential-like text; no remote endpoint is exposed.
- **`analyzer.py`**: Handles HTTPS Git clones (SSRF-validated), ZIP uploads (Zip-Slip confined), AST/SQL/Python symbol indexing, cross-layer entity & relationship graph construction, and deterministic consistency rule evaluation (`RULE-01` through `RULE-06`).
- **`agent_and_repair.py`**: Orchestrates **19 built-in engineering tools** plus relevant enabled read-only MCP tools, powered by multi-layer **Superlinked SIE** semantic retrieval (`superlinked-sie-bge-m3` / `superlinked-sie-local-adapter`), generates non-destructive patches + negative regression tests, isolates repairs in `.rastrea/isolated/<repairPlanId>`, executes `node --test` verification, and runs the 3-fixture empirical benchmark suite.
- **`safety.py`**: Enforces `PermissionGuard`, `AuditService`, secret redaction, SSRF host checks, and path traversal confinement (`/tmp/rastrea-sandbox`).

## Persistence Schema

Versioned SQLite migrations create all 18 core tables (`organizations`, `users`, `repositories`, `repository_versions`, `indexed_files`, `code_symbols`, `authorization_entities`, `authorization_relationships`, `investigations`, `investigation_steps`, `tool_executions`, `findings`, `finding_evidence`, `repair_plans`, `patches`, `approvals`, `verification_runs`, `audit_logs`) plus `sie_embeddings` and `benchmark_runs`.

## API Endpoints

Full interactive API index available at `GET /api/docs`.

The frontend **Overview** is a standalone introduction and local-agent setup guide. The former analytics overview is the separate **Dashboard** view. `GET /api/mcp/client-config` returns only the local interpreter and MCP server script path to loopback clients so the page can generate copyable agent configuration; it does not return credentials or environment variables.
