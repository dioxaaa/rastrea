# RASTREA

**Autonomous Cross-Layer Authorization Consistency Auditor**

RASTREA discovers, investigates, explains, and safely repairs authorization inconsistencies across frontend UI guards, backend API routes, middleware, role registries, database Row-Level Security (RLS) policies, and regression tests.

> **Core engineering question:** *"Does every layer of this software system enforce the same authorization rules?"*

---

## Why RASTREA?

Modern applications distribute access control across multiple tiers. A React component may hide administrative buttons behind a role check while the backend handler forgets `requireRole(['admin'])`, or a permissive PostgreSQL RLS policy (`USING (true)`) may silently override an API ownership filter at the database tier.

RASTREA pairs deterministic AST/SQL parsing with **Superlinked Inference Engine (SIE)** semantic retrieval and cross-encoder reranking, an interactive cross-layer authorization graph, plain-English explanations, and a human-gated isolated repair sandbox so every finding is grounded in real code and every patch passes real tests before acceptance.

---

## Key Capabilities

### 1. Overview Introduction and Security Dashboard (`src/components/HomeView.tsx`, `src/components/OverviewView.tsx`)
- **Overview**: RASTREA introduction, audit workflow, and copyable local MCP setup for Claude Code, VS Code, and other stdio-capable agents.
- **Dashboard**: Security posture analytics, findings trend, severity breakdown, and benchmark/report actions.
- **7-Day Authorization Findings Trend**: Interactive Recharts area sparkline tracking open findings against verified/repaired fixes over time.
- **Findings by Severity**: Bar chart and breakdown across `Critical`, `High`, `Medium`, and `Low` severity tiers.
- **Report Export**: Download structured audit reports directly from Dashboard in **JSON** (`rastrea-audit-report-*.json`) or formula-escaped **CSV** (`rastrea-audit-report-*.csv`).
- **4-Step Quick Workflow & Plain-Language Guidance**: Step-by-step launcher (`1. Add Repo` -> `2. Run Scan` -> `3. Fix Issues` -> `4. Run Tests`), interactive **`!` How It Works** modal, and inline **`!` Help Tips** beside metrics and charts.

### 2. Global Search & Keyboard Navigation (`src/components/GlobalHeaderSearch.tsx`, `src/components/KeyboardShortcutsModal.tsx`)
- **Global Search (`Cmd+K` / `Ctrl+K` / `/`)**: Search across repositories, findings, and investigations from any screen with keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`).
- **Keyboard Shortcuts Menu (`?`)**: Press `?` anywhere outside text inputs to inspect and jump directly to shortcuts:
  - `H` Overview · `O` Dashboard · `R` Repositories · `I` / `N` Investigations · `G` Topology (Graph View) · `F` Findings · `P` Repairs · `V` Verification · `A` Audit Logs · `S` Settings · `T` Toggle Theme · `!` How It Works · `?` Shortcuts Menu.

### 3. Repository Intelligence (`python_backend/analyzer.py`)
- **Multiple ingestion modes**: Connect HTTPS Git repositories (protocol-locked, credential-free, SSRF-checked), upload `.zip` archives (Zip-Slip, symlink, and decompression-size bounded), or explore three built-in executable demo applications.
- **Multi-layer deterministic indexing**: Extracts JavaScript/TypeScript handlers and React UI guards, SQL DDL and PostgreSQL RLS policies, and Python AST symbols classified by layer (`frontend`, `backend`, `middleware`, `auth_service`, `database`, `config`, `test`).
- **Noise exclusion**: Skips `node_modules`, build artifacts, `.git`, `.rastrea`, lockfiles, and symlinks while tracking snapshots and line counts.

### 4. Superlinked SIE Semantic Retrieval (`python_backend/sie_client.py`)
- Connects to **Superlinked Inference Engine (SIE)** (`https://api.superlinked.com`) using:
  - **`BAAI/bge-m3`** dense vector encoding via `POST /v1/encode/BAAI%2Fbge-m3`
  - **`Qwen/Qwen3-Reranker-0.6B`** cross-encoder reranking via `POST /v1/score/Qwen%2FQwen3-Reranker-0.6B`
- Encodes structured symbols with file path, symbol signature, architectural layer, language, and redacted code excerpts.
- Exposes live health and vector sync diagnostics in **Settings & Runtime** (`/api/sie/check` and `/api/sie/sync-all`).
- Transparently falls back to a clearly labeled local cosine vector adapter (`local_fallback`) when offline or unconfigured—never fabricating live SIE scores.

### 5. MCP Server Integrations (`python_backend/mcp_integration.py`)
- Connects to trusted external MCP tools and exposes RASTREA's own read-only tools to local agents using the official **MCP Python SDK 2.4.0**.
- Supports local **stdio** servers and **Streamable HTTP** endpoints. Server definitions and environment-variable references are stored in the private `.rastrea/mcp_servers.json` file; secrets remain in the backend process environment.
- Discovers tool schemas and annotations, lets users enable tools individually, and can invoke relevant enabled read-only search tools during an investigation.
- Requests an explicit, one-time approval for tools that are not declared read-only or that may cause side effects. Tool outputs are size-limited, secret-redacted, and included in the investigation trace.
- MCP server management and invocation endpoints accept local clients only. External calls have bounded timeouts and fail without interrupting the existing audit workflow.
- The **Overview** home page introduces RASTREA and provides copyable stdio setup for Claude Code, VS Code, and other local MCP-capable agents. Its **Dashboard** remains the separate analytics workspace.

### 6. Authorization Topology & Consistency Rules
- Builds persistent `authorization_entities` and `authorization_relationships` across roles, permissions, UI controls, API endpoints, middleware, database tables/policies, sensitive mutations, and test suites.
- Evaluates deterministic cross-layer rules backed by multi-source evidence (`sie_semantic`, `ast_deterministic`, `sql_parser`, `graph_analysis`):
  - **`RULE-01-MISSING-BACKEND-AUTH`**: UI restricts privileged actions to specific roles, while mutating backend routes omit role validation.
  - **`RULE-02-CONFLICTING-DB-POLICY`**: Permissive PostgreSQL RLS policies (`USING (true)` / unrestricted roles) contradict backend ownership or tenant isolation.
  - **`RULE-03-PRIVILEGE-ESCALATION`**: Handlers pass unsanitized `req.body` payloads into object-spread mutations without stripping `role` or `permissions`.
  - **`RULE-05-UNPROTECTED-SENSITIVE-OP`**: Mutating endpoints lacking inline authentication middleware (flagged as a hypothesis for human verification when upstream router guards may apply).
  - **`RULE-06-MISSING-REGRESSION-TESTS`**: Sensitive operations and authorization boundaries lack negative denial (`403` / RLS / mass-assignment) tests.

### 7. Investigation Engine & Human-Gated Isolated Repair (`python_backend/agent_and_repair.py`)
- Runs **19 built-in analysis tools** across `frontend`, `backend`, `auth_service`, and `database` layers, with relevant enabled read-only MCP tools, and streams progress via Server-Sent Events (`/api/investigations/:id/stream`).
- Generates unified diffs paired with negative regression tests inside `RepairPlan` records.
- **Mandatory human approval**: Applying patches is blocked (`409 HUMAN_APPROVAL_REQUIRED`) until explicitly approved in **Repairs & Approvals**.
- **Isolated sandbox verification**: Copies the repository into `.rastrea/isolated/<repairPlanId>`, applies patches without touching original files, and executes real `node --test --test-reporter=tap` verification suites.

---

## Security & API Key Protection

RASTREA enforces defense-in-depth across credential handling, code ingestion, database persistence, and automated actions:

- **Server-Side-Only Secret Storage**: `SIE_API_KEY` is loaded strictly on the server from `.env` (gitignored via `.env*`, permissions `0600`) or environment secrets. No `VITE_*` client key exists, and API keys are never sent to the browser or written into SQLite.
- **HTTPS Credential Guard**: `SIE_BASE_URL` must use `https://` (except explicit localhost development) before sending Bearer authorization headers.
- **Automatic Secret Redaction**: `redact_secrets()` scrubs Superlinked keys (`sk-sie-...`), generic keys (`sk-...`, `AIza...`, `ghp_...`, `xox...`), JWT/Bearer tokens, private key blocks, and inline password/token assignments from indexed symbol excerpts, tool outputs, verification logs, audit logs, and HTTP error payloads.
- **Safe Repository Ingestion**:
  - HTTPS Git cloning blocks embedded URL credentials (`user:pass@`), non-HTTPS protocols (`file://`, `ssh://`), interactive prompts (`GIT_TERMINAL_PROMPT=0`), flag injection (`--`), private/loopback/IPv6 link-local/cloud metadata hosts, and DNS resolution to non-global IPs.
  - ZIP archive uploads enforce Zip-Slip path confinement (`resolve_confined_path`), skip symlink entries, and cap archives at `5,000` entries and `100 MB` uncompressed output.
- **Hard-Blocked & Approval-Gated Boundaries (`PermissionGuard`)**: Permanently blocks `delete_repository`, `push_branch`, `deploy_changes`, `arbitrary_shell`, `modify_production`, and `expose_secrets`; gates `apply_patch`, test execution, and builds behind human approval.
- **Persistence & HTTP Hardening**: Parameterized SQLite queries inside `.rastrea/rastrea.db` (`0700` directory / `0600` DB file) plus `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` response headers.

---

## Tech Stack

- **Frontend & PWA**: React 19, Vite 8, Tailwind CSS v4, Recharts 3, Lucide React, `vite-plugin-pwa` (Workbox offline cache & desktop/mobile install)
- **Primary Backend**: **Python 3.11** (`python_backend/`) using standard-library `ThreadingHTTPServer`, `sqlite3`, `ast`, `zipfile`, `difflib`, `subprocess`
- **Dev Host Proxy**: Express + Node.js (`tsx server.ts`) proxying `/api/*` and SSE streams to Python 3.11 and serving the Vite SPA on port `3000`
- **Semantic Retrieval**: **Superlinked Inference Engine (SIE)** (`BAAI/bge-m3` + `Qwen/Qwen3-Reranker-0.6B`) with offline local cosine vector fallback

---

## Quickstart & Running Locally

### Option A: Development Mode (Vite + Express Proxy + Python 3.11 Backend)
```bash
npm install
python -m pip install -r requirements.txt
npm run dev
```

### Option B: Standalone Python 3.11 + Built Offline PWA
```bash
npm install
npm run build
python -m pip install -r requirements.txt
python3 -m python_backend.server --port 3000
# Or use the convenience launcher:
./run-local.sh
```
Open **http://localhost:3000**, use **Install App** in the sidebar to install RASTREA locally with offline support, or export your full database snapshot anytime from **Settings -> Export Snapshot (.json)**.

### Environment Variables (Optional for Offline Mode)
Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Purpose | Default / Notes |
| --- | --- | --- |
| `SIE_API_KEY` | Superlinked Inference Engine Bearer key (`sk-sie-...`) for live `BAAI/bge-m3` encoding & `Qwen/Qwen3-Reranker-0.6B` reranking | Optional; server-side only; local cosine vector adapter runs offline |
| `SIE_BASE_URL` | Superlinked SIE HTTPS API base URL | `https://api.superlinked.com` |
| `APP_URL` | Hosted application URL | Provided automatically in cloud environments |
| `MCP_GITHUB_TOKEN` | Example credential for a configured MCP server | Optional placeholder; referenced by name in Settings, never entered into the browser or sent to the model |

### Configure MCP servers

1. Install the Python dependency with `python -m pip install -r requirements.txt`, then restart Rastrea.
2. Open **Settings & Runtime → MCP Servers → Add server**.
3. Choose **stdio** for a local MCP process (executable plus argument list) or **Streamable HTTP** for an HTTP(S) endpoint. For HTTP authentication or stdio credentials, first place secrets in the backend `.env` or process environment, then enter only environment-variable references in the form (for example, `Authorization=MCP_GITHUB_TOKEN`).
4. Confirm that you trust the server, add it, and select **Test connection**. Rastrea displays the discovered tools without displaying the server URL, executable arguments, headers, or environment-variable references.
5. Enable only the tools you need. During investigations, Rastrea considers enabled tools whose descriptions match the objective and invokes only tools explicitly annotated read-only with a simple query-style input. Use **Run** for a manual tool call. Any other tool requires a separate, one-time approval after you review the arguments.

MCP configuration is stored locally in `.rastrea/mcp_servers.json` with restrictive file permissions. Use a direct executable and argument list for stdio; Rastrea does not invoke a shell. Only selected environment-variable references are passed to an MCP server, along with a small set of non-secret runtime variables required to launch it.

**Supported transports and limitations:** stdio and Streamable HTTP are supported by the official SDK. Legacy HTTP+SSE transport is not exposed by the UI. HTTP is allowed only for loopback endpoints; HTTPS endpoints resolving to private, link-local, or reserved addresses are blocked. OAuth browser flows, resource subscriptions, and multi-user credential isolation are not implemented. MCP tools are subject to the 20-second connection/discovery and 30-second invocation timeouts.

**Security considerations:** add only MCP servers you trust. A stdio server runs as the Rastrea operating-system user and receives its configured arguments and selected environment variables. Tool descriptions and results are untrusted external content; keep tool scopes narrow and review side effects before approval. The local-only MCP management API is not an authentication system—do not expose the app or backend directly to untrusted networks.

### Add RASTREA to a local AI agent

RASTREA also provides a local MCP server at `python_backend/mcp_server.py`. It uses stdio and exposes only read-only tools:

- `get_rastrea_status` — counts of indexed repositories and existing findings.
- `list_repositories` — repository names, indexing status, and language/framework summaries; local filesystem paths are omitted.
- `list_findings` — bounded, redacted finding summaries with optional repository ID and severity filters; code evidence snippets are omitted.

Install the requirements from the RASTREA repository first:

```bash
python -m pip install -r requirements.txt
```

In Claude Code, run the following command and replace the script path with the absolute path to your local checkout:

```bash
claude mcp add --transport stdio --scope user rastrea -- python "/absolute/path/to/rastrea/python_backend/mcp_server.py"
```

For VS Code, add the following to `.vscode/mcp.json`, replacing the script path and using the Python interpreter where RASTREA's requirements are installed:

```json
{
  "servers": {
    "rastrea": {
      "type": "stdio",
      "command": "python",
      "args": ["/absolute/path/to/rastrea/python_backend/mcp_server.py"]
    }
  }
}
```

On Windows, use an absolute Windows path in the `args` array (for example, `C:\\Users\\you\\src\\rastrea\\python_backend\\mcp_server.py`). The script locates the RASTREA checkout itself, so the agent does not need to start in the repository directory. The Overview page can copy the exact interpreter and script path for this running local installation; its generated config contains no credentials or environment variables.

For another **local** MCP-capable agent, configure a stdio server with the same `command` and `args`. Agent-specific config file formats differ; use that agent's MCP settings and paste the corresponding launch values. Hosted clients such as ChatGPT web connectors or hosted Devin cannot launch a process on your computer. This setup does not expose a remote endpoint; do not make the local server publicly reachable. A remote authenticated Streamable HTTP server is not implemented.

### Run Tests, Typecheck, and Production Build
```bash
npm run lint
python3 -m unittest -v tests/test_python_backend.py
node --test tests/rastrea.test.mjs
npm run build
```

---

## Included Demo Fixtures

RASTREA automatically registers three executable demonstration repositories on startup:

1. **`fixtures/demo1-missing-backend-auth/`** (*SentinelOps Admin Portal*) — React UI hides admin actions (`DELETE /api/admin/users/:id`, `POST /api/admin/users/:id/suspend`), while Express handlers enforce `requireAuth` without `requireRole(['admin'])`.
2. **`fixtures/demo2-conflicting-db-policy/`** (*VaultLedger Billing Service*) — Backend enforces invoice ownership checks while PostgreSQL migration SQL includes an unrestricted permissive RLS policy (`USING (true)`).
3. **`fixtures/demo3-privilege-escalation/`** (*PulseHR Employee Directory*) — Self-service `PATCH /api/users/me` forwards raw `req.body` into an object-spread repository update, enabling self-elevation to `super_admin`.

See [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) for a step-by-step walkthrough.

---

## Project Structure

```text
├── fixtures/                   # Executable multi-layer demo repositories
├── public/                     # PWA icons and RASTREA brand assets
├── python_backend/             # Primary Python 3.11 backend (DB, SIE, AST/SQL analyzer, agent, safety, MCP server)
├── server.ts                   # Express host server & /api proxy to Python 3.11 backend
├── server/                     # Node/TypeScript reference service modules (covered by Node tests)
├── shared/types.ts             # Shared TypeScript domain contracts
├── src/
│   ├── App.tsx                 # Overview intro, dashboard/workbench shell, navigation, keyboard shortcuts & modals
│   ├── lib/api.ts              # Typed frontend API client with offline localStorage cache fallback
│   └── components/             # Home intro/MCP setup, Dashboard (Recharts + Report Export), Global Search, Shortcuts, How It Works,
│                               # Repositories, Investigations, Topology Graph, Findings, Repairs, Verification, Audit, Settings
├── tests/
│   ├── test_python_backend.py  # Python 3.11 backend, security & benchmark test suite
│   └── rastrea.test.mjs        # Node safety & benchmark integration test suite
├── ARCHITECTURE.md             # Service boundaries & persistence overview
└── DEMO_SCRIPT.md              # Step-by-step evaluation script
```

---

## Key API Endpoints

Full API metadata is served at `GET /api/docs`:

- `GET /api/health` & `GET /api/overview` — Platform metrics, 7-day findings trend, Python runtime info, and Superlinked SIE health/vector stats
- `GET /api/offline/export` — Download full JSON snapshot of repositories, graphs, findings, repairs, verifications, and audit logs
- `POST /api/sie/check` & `POST /api/sie/sync-all` — Live Superlinked SIE connectivity validation and repository vector syncing
- `/api/mcp/servers` — Local-only MCP server configuration, connection testing, tool enablement, and guarded tool invocation
- `POST /api/repositories/git`, `POST /api/repositories/upload`, `POST /api/repositories/:id/index`, `POST /api/repositories/:id/search`
- `GET /api/repositories/:id/graph`, `POST /api/repositories/:id/graph/build`
- `POST /api/investigations`, `GET /api/investigations/:id`, `GET /api/investigations/:id/stream` (SSE)
- `GET /api/findings`, `POST /api/findings/:id/repair`, `POST /api/approvals/:id/decide`, `POST /api/repairs/:id/apply`
- `GET /api/verifications`, `POST /api/verifications/:repairPlanId/run`
- `GET /api/audit-logs`, `POST /api/safety/probe`, `POST /api/benchmarks/run`
