# RASTREA Architecture

## Service Boundaries (`server/services/`)

- **RepositoryService** (`repositoryService.ts`): Manages HTTPS Git clones (SSRF-validated), ZIP archive uploads (Zip-Slip confined), and competition fixture registration.
- **IndexingService** (`indexingService.ts`): Walks source trees excluding build/dependency directories, detects languages and frameworks, parses JS/TS AST via `@babel/parser`, and extracts SQL DDL/RLS policies and Python definitions with exact line ranges.
- **SIERetrievalService** (`sieRetrievalService.ts`): Integrates `@superlinked/sie-sdk` (`SIEClient`) for dense vector encoding (`BAAI/bge-m3`) and cross-encoder reranking (`BAAI/bge-reranker-v2-m3`) with metadata filtering and explicit fallback signaling.
- **CodeAnalysisService** (`codeAnalysisService.ts`): Identifies frontend UI role guards, backend endpoints, inherited router middleware, role/permission maps, PostgreSQL RLS predicates, repository mass-assignment sinks, and negative test coverage.
- **AuthorizationGraphService** (`authorizationGraphService.ts`): Persists `authorization_entities` and `authorization_relationships` and runs 6 deterministic consistency rules.
- **InvestigationAgent** (`investigationAgent.ts`): Orchestrates 19 controlled security tools using `@google/genai` (`gemini-4-hydrogen`) FunctionDeclarations or deterministic execution when `GEMINI_API_KEY` is unset, streaming progress via SSE.
- **FindingService** (`findingService.ts`): Manages findings, supporting multi-source evidence, and repair plan creation.
- **ApprovalService, RepairService, VerificationService** (`repairVerificationService.ts`): Enforces explicit human approvals, applies patches strictly in isolated directories, executes allowlisted test commands via `execFile`, and updates finding verification statuses based on real exit codes.
- **SafetyService** (`safetyService.ts`): Implements `PermissionGuard`, `AuditService`, secret redaction, SSRF host checks, and path traversal confinement.
- **BenchmarkService** (`benchmarkService.ts`): Measures precision, recall, false-positive rate, evidence accuracy, repair rate, verification pass rate, and blocked unsafe actions across labeled fixtures.

## Persistence Schema (`server/db.ts`)

Versioned SQLite migrations create all 18 core tables (`organizations`, `users`, `repositories`, `repository_versions`, `indexed_files`, `code_symbols`, `authorization_entities`, `authorization_relationships`, `investigations`, `investigation_steps`, `tool_executions`, `findings`, `finding_evidence`, `repair_plans`, `patches`, `approvals`, `verification_runs`, `audit_logs`) plus `sie_embeddings` and `benchmark_runs`.

## API Endpoints (`server/routes.ts`)

Full interactive API index available at `GET /api/docs`.
