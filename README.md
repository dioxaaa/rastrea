# RASTREA — Agentic Cross-Layer Authorization Consistency Auditor

RASTREA discovers, investigates, explains, and safely repairs authorization inconsistencies across frontend components, backend routes, middleware, role registries, database Row-Level Security policies, and regression tests.

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` or set secrets in the environment:
   - `GEMINI_API_KEY`: Gemini API key for autonomous `gemini-4-hydrogen` tool-calling investigations.
   - `SIE_API_KEY`: Superlinked Inference Engine (SIE) Serverless key (`sk-sie-...`).
   - `SIE_BASE_URL`: Defaults to `https://api.superlinked.com`.

3. **Run development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

4. **Run tests & typecheck**:
   ```bash
   npm run lint
   node --test tests/schemalens.test.mjs
   npm run build
   ```

## Core Workflow

1. **Connect & Index**: Register Git HTTPS URLs, upload `.zip` archives, or inspect the three executable demonstration fixtures (`fixtures/demo1-*`, `demo2-*`, `demo3-*`).
2. **Superlinked SIE Retrieval**: Symbols and SQL policies are encoded via `@superlinked/sie-sdk` (`BAAI/bge-m3`) and reranked with `BAAI/bge-reranker-v2-m3`. When `SIE_API_KEY` is absent or unreachable, the service degrades transparently to a labeled local fallback adapter.
3. **Authorization Graph & Consistency Rules**: Builds an evidence-backed entity-relationship graph and evaluates 6 cross-layer consistency rules.
4. **Human Approval & Isolated Verification**: Proposed patches and regression tests require explicit human approval, are applied only in isolated workspaces under `.schemalens/isolated/`, and are verified with real `node --test` execution.
