# RASTREA

**Autonomous Cross-Layer Authorization Consistency Auditor**

RASTREA discovers, investigates, explains, and safely repairs authorization inconsistencies across frontend UI guards, backend API routes, middleware, role registries, database Row-Level Security (RLS) policies, and regression tests.

> **Core engineering question:** *"Does every layer of this software system enforce the same authorization rules?"*

---

## Why RASTREA?

Modern applications distribute access control across multiple tiers. A frontend view may hide admin buttons behind a role check, while the backend handler forgets to enforce `requireRole(['admin'])`, or a permissive PostgreSQL RLS policy (`USING (true)`) silently overrides an ownership filter at the database tier.

RASTREA combines deterministic AST/SQL analysis, **Superlinked Inference Engine (SIE)** semantic retrieval, an evidence-backed authorization graph, and a human-gated repair pipeline so every finding is grounded in verifiable source code and every patch is tested in an isolated workspace before acceptance.

---

## Key Capabilities

### 1. Repository Intelligence (`server/services/repositoryService.ts`, `indexingService.ts`)
- **Multiple ingestion modes**: Connect HTTPS Git repositories (with SSRF host/protocol validation), upload `.zip` archives (with Zip-Slip path confinement), or audit the three built-in executable fixtures.
- **Deterministic multi-layer indexing**: Parses JavaScript/TypeScript via `@babel/parser` & `@babel/traverse`, extracts SQL DDL & PostgreSQL RLS policies, and parses Python symbols with exact file paths, layer classification (`frontend`, `backend`, `middleware`, `auth_service`, `database`, `config`, `test`), and line ranges.
- **Noise exclusion**: Skips `node_modules`, build artifacts, lockfiles, and binaries while tracking repository versions and indexing metrics.

### 2. Superlinked SIE Semantic Retrieval (`server/services/sieRetrievalService.ts`)
- Integrates the official `@superlinked/sie-sdk` (`SIEClient`) against `https://api.superlinked.com` using **`BAAI/bge-m3`** dense vector encoding and **`BAAI/bge-reranker-v2-m3`** cross-encoder reranking.
- Encodes structured symbol representations with repository, file, symbol, layer, language, and line-range metadata.
- Validates `SIE_API_KEY` hygiene (including catching masked/non-ASCII placeholder keys cleanly) and exposes `/api/sie/check` and `/api/sie/sync-all` vector diagnostics.
- Degrades transparently to a clearly labeled `local_fallback` mode when `SIE_API_KEY` is absent or unreachable—never fabricating live SIE scores.

### 3. Authorization Graph & Cross-Layer Consistency Rules (`server/services/authorizationGraphService.ts`, `codeAnalysisService.ts`)
- Constructs persistent `authorization_entities` and `authorization_relationships` across roles, permissions, UI guards, API endpoints, middleware, database tables/policies, sensitive operations, and test suites.
- Evaluates deterministic consistency rules backed by multi-source evidence (`sie_semantic`, `ast_deterministic`, `sql_parser`, `graph_analysis`):
  - **`RULE-01-MISSING-BACKEND-AUTH`**: UI restricts privileged actions to specific roles, while mutating backend routes omit role validation.
  - **`RULE-02-CONFLICTING-DB-POLICY`**: Permissive PostgreSQL RLS policies (`USING (true)` / unrestricted roles) contradict backend ownership or tenant isolation.
  - **`RULE-03-PRIVILEGE-ESCALATION`**: Handlers forward unsanitized `req.body` payloads into object-spread repository mutations without stripping `role` or `permissions`.
  - **`RULE-05-UNPROTECTED-SENSITIVE-OP`**: Mutating endpoints missing inline authentication middleware (flagged as a hypothesis for human verification when upstream router guards may apply).
  - **`RULE-06-MISSING-REGRESSION-TESTS`**: Sensitive operations and authorization boundaries lack negative denial (`403` / RLS / mass-assignment) regression tests.

### 4. Autonomous Investigation Agent (`server/services/investigationAgent.ts`)
- Orchestrates **19 controlled engineering tools** (`search_repository`, `semantic_search`, `inspect_file`, `inspect_symbol`, `find_api_routes`, `inspect_authentication`, `inspect_role_definitions`, `inspect_database_policies`, `inspect_dependencies`, `inspect_tests`, `build_authorization_graph`, `analyze_access_consistency`, `generate_repair_plan`, `generate_patch`, `inspect_diff`, `run_targeted_tests`, `run_repository_tests`, `run_build`, `generate_audit_report`).
- Uses `@google/genai` (`gemini-4-hydrogen`) `FunctionDeclarations` when `GEMINI_API_KEY` is configured, or falls back cleanly to a deterministic multi-step pipeline when unset.
- Streams step progress and tool execution telemetry live via Server-Sent Events (`/api/investigations/:id/stream`).

### 5. Human-Gated Isolated Repair & Test Verification (`server/services/repairVerificationService.ts`)
- Generates unified diffs alongside negative regression tests inside structured `RepairPlan` records.
- **Mandatory human approval**: Applying patches is blocked (`409 HUMAN_APPROVAL_REQUIRED`) until explicitly approved in the Repair Center.
- **Isolated workspace patching**: Copies the repository to `.schemalens/isolated/<repairPlanId>`, applies patches there without mutating the original source tree, and executes real `node --test --test-reporter=tap` runs to verify fixes from actual exit codes and TAP results.

### 6. Safety Guardrails & Audit Ledger (`server/services/safetyService.ts`, `benchmarkService.ts`)
- **`PermissionGuard`**: Allows read-only inspection, gates mutations/test execution on human approval, and permanently blocks prohibited operations (`push_branch`, `delete_repository`, `deploy_changes`, arbitrary shell execution, private-network SSRF URLs, and path traversal).
- **Immutable Audit Ledger**: Records tool calls, policy blocks, approvals, and verification runs with automatic secret redaction.
- **3-Fixture Benchmark Suite**: Evaluates precision, recall, false-positive rate, evidence accuracy, repair success rate, regression test pass rate, and blocked unsafe actions.

---

## Tech Stack

- **Frontend & PWA**: React 19, Vite 8, Tailwind CSS v4, `vite-plugin-pwa` (Workbox offline cache & standalone device install)
- **Primary Backend**: **Python 3.11** (`python_backend/`) using zero-dependency standard library (`ThreadingHTTPServer`, `sqlite3`, `ast`, `zipfile`, `difflib`, `subprocess`)
- **Dev Host Proxy**: Node.js (`tsx server.ts`) proxying `/api/*` + SSE streams to Python 3.11 and serving Vite SPA
- **AI & Retrieval**: `@google/genai` / Gemini REST (`gemini-4-hydrogen`), Superlinked Inference Engine (`BAAI/bge-m3`, `BAAI/bge-reranker-v2-m3`)

---

## Quickstart & Running Offline Locally

### Option A: Standalone Python 3.11 + Offline PWA (Local Device, Zero Cloud Needed)
```bash
pnpm install
pnpm run build
python3 -m python_backend.server --port 3000
# Or run the convenience launcher:
./run-local.sh
```
Open **http://localhost:3000**, click **Install App** in the top bar (or browser install prompt) to save RASTREA as a standalone desktop/mobile app with offline caching, or export your full audit database anytime from **Settings -> Save Audit Snapshot (.json)**.

### Option B: Development Mode (Vite + Python Backend Proxy)
```bash
pnpm run dev
```

### Environment Variables (Optional for Offline Mode)
Copy `.env.example` or configure runtime secrets when online:

| Variable | Purpose | Default / Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Enables autonomous `gemini-4-hydrogen` tool-calling investigations | Optional; deterministic Python orchestrator runs offline |
| `SIE_API_KEY` | Superlinked Inference Engine key (`sk-sie-...`) for live encoding & reranking | Optional; deterministic cosine fallback runs offline |
| `SIE_BASE_URL` | Superlinked SIE API base URL | `https://api.superlinked.com` |
| `APP_URL` | Hosted application URL for runtime links | Provided automatically in cloud environments |

### Run Tests, Typecheck, and Production Build
```bash
pnpm run lint
python3 -m unittest -v tests/test_python_backend.py
node --test tests/schemalens.test.mjs
pnpm run build
```

---

## Included Demo Fixtures

RASTREA automatically registers three executable demonstration repositories on startup:

1. **`fixtures/demo1-missing-backend-auth/`** (*SentinelOps Admin Portal*) — React UI hides admin controls (`DELETE /api/admin/users/:id`, `POST /api/admin/users/:id/suspend`), while Express handlers enforce `requireAuth` without `requireRole(['admin'])`.
2. **`fixtures/demo2-conflicting-db-policy/`** (*VaultLedger Billing Service*) — Backend enforces invoice ownership checks while PostgreSQL migration SQL defines an unrestricted permissive RLS policy (`USING (true)`).
3. **`fixtures/demo3-privilege-escalation/`** (*PulseHR Employee Directory*) — Self-service `PATCH /api/users/me` forwards raw `req.body` into an object-spread repository update, enabling self-elevation to `super_admin`.

See [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) for a step-by-step walkthrough.

---

## Project Structure

```text
├── fixtures/                   # Executable multi-layer demo repositories
├── public/assets/aistudio/     # RASTREA brand logo assets
├── server/
│   ├── db.ts                   # node:sqlite database & versioned SQL migrations (18+ tables)
│   ├── routes.ts               # REST & SSE API routes (/api/*)
│   └── services/               # Indexing, SIE, AST/SQL analysis, graph, agent, repair, safety, benchmarks
├── shared/types.ts             # Shared TypeScript domain contracts
├── src/
│   ├── App.tsx                 # Main RASTREA shell, navigation & theme toggle
│   ├── lib/api.ts              # Typed frontend API client
│   └── components/             # Overview, Repositories, Investigations, Graph, Findings, Repair, Verification, Audit, Settings
├── tests/schemalens.test.mjs   # Integration & safety test suite
├── ARCHITECTURE.md             # Service boundaries & persistence overview
└── DEMO_SCRIPT.md              # Step-by-step evaluation script
```

---

## Key API Endpoints

Full interactive API metadata is served at `GET /api/docs`:

- `GET /api/health` & `GET /api/overview` — Platform metrics, Gemini status, and SIE health/vector counts
- `POST /api/sie/check` & `POST /api/sie/sync-all` — Live SIE connectivity validation and repository vector syncing
- `POST /api/repositories/git`, `POST /api/repositories/upload`, `POST /api/repositories/:id/index`, `POST /api/repositories/:id/search`
- `GET /api/repositories/:id/graph`, `POST /api/repositories/:id/graph/build`
- `POST /api/investigations`, `GET /api/investigations/:id`, `GET /api/investigations/:id/stream` (SSE)
- `GET /api/findings`, `POST /api/findings/:id/repair`, `POST /api/approvals/:id/decide`, `POST /api/repairs/:id/apply`
- `GET /api/verifications`, `POST /api/verifications/:repairPlanId/run`
- `GET /api/audit-logs`, `POST /api/safety/probe`, `POST /api/benchmarks/run`
