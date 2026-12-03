import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), '.schemalens');
const DB_PATH = path.join(DATA_DIR, 'schemalens.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  runMigrations(db);
  seedDefaults(db);

  dbInstance = db;
  return db;
}

interface Migration {
  id: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    id: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS repositories (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_url TEXT,
        local_path TEXT NOT NULL,
        default_branch TEXT NOT NULL DEFAULT 'main',
        is_synthetic_fixture INTEGER NOT NULL DEFAULT 0,
        indexing_status TEXT NOT NULL DEFAULT 'pending',
        indexing_progress INTEGER NOT NULL DEFAULT 0,
        total_files INTEGER NOT NULL DEFAULT 0,
        relevant_lines INTEGER NOT NULL DEFAULT 0,
        languages_json TEXT NOT NULL DEFAULT '[]',
        frameworks_json TEXT NOT NULL DEFAULT '[]',
        sie_indexed_count INTEGER NOT NULL DEFAULT 0,
        last_indexed_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS repository_versions (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        commit_hash TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        indexed_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS indexed_files (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        version_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        language TEXT NOT NULL,
        layer TEXT NOT NULL,
        line_count INTEGER NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        is_test INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (version_id) REFERENCES repository_versions(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_indexed_files_repo ON indexed_files(repository_id);

      CREATE TABLE IF NOT EXISTS code_symbols (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        file_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        symbol_kind TEXT NOT NULL,
        layer TEXT NOT NULL,
        language TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        signature TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        auth_relevant INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (file_id) REFERENCES indexed_files(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_code_symbols_repo ON code_symbols(repository_id);

      CREATE TABLE IF NOT EXISTS authorization_entities (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        name TEXT NOT NULL,
        layer TEXT NOT NULL,
        file_path TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_auth_entities_repo ON authorization_entities(repository_id);

      CREATE TABLE IF NOT EXISTS authorization_relationships (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        source_entity_id TEXT NOT NULL,
        target_entity_id TEXT NOT NULL,
        relationship_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        confidence REAL NOT NULL,
        supported INTEGER NOT NULL DEFAULT 1,
        contradicts INTEGER NOT NULL DEFAULT 0,
        explanation TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (source_entity_id) REFERENCES authorization_entities(id) ON DELETE CASCADE,
        FOREIGN KEY (target_entity_id) REFERENCES authorization_entities(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_auth_rels_repo ON authorization_relationships(repository_id);

      CREATE TABLE IF NOT EXISTS investigations (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        title TEXT NOT NULL,
        objective TEXT NOT NULL,
        status TEXT NOT NULL,
        agent_model TEXT NOT NULL,
        sie_mode TEXT NOT NULL,
        plan_summary TEXT NOT NULL DEFAULT '',
        started_at TEXT NOT NULL,
        completed_at TEXT,
        duration_ms INTEGER,
        error_message TEXT,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS investigation_steps (
        id TEXT PRIMARY KEY,
        investigation_id TEXT NOT NULL,
        step_order INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL,
        reasoning TEXT,
        started_at TEXT,
        completed_at TEXT,
        FOREIGN KEY (investigation_id) REFERENCES investigations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS tool_executions (
        id TEXT PRIMARY KEY,
        investigation_id TEXT NOT NULL,
        step_id TEXT,
        tool_name TEXT NOT NULL,
        arguments_json TEXT NOT NULL,
        result_summary TEXT NOT NULL,
        result_json TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        executed_at TEXT NOT NULL,
        FOREIGN KEY (investigation_id) REFERENCES investigations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS findings (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        investigation_id TEXT,
        rule_id TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        severity TEXT NOT NULL,
        status TEXT NOT NULL,
        affected_components_json TEXT NOT NULL,
        root_cause TEXT NOT NULL,
        explanation TEXT NOT NULL,
        confidence REAL NOT NULL,
        potential_impact TEXT NOT NULL,
        recommended_remediation TEXT NOT NULL,
        verification_procedure TEXT NOT NULL,
        is_hypothesis INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_findings_repo ON findings(repository_id);

      CREATE TABLE IF NOT EXISTS finding_evidence (
        id TEXT PRIMARY KEY,
        finding_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        layer TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        snippet TEXT NOT NULL,
        retrieval_source TEXT NOT NULL,
        confidence REAL NOT NULL,
        explanation TEXT NOT NULL,
        FOREIGN KEY (finding_id) REFERENCES findings(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS repair_plans (
        id TEXT PRIMARY KEY,
        finding_id TEXT NOT NULL,
        repository_id TEXT NOT NULL,
        investigation_id TEXT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        risk_notes TEXT NOT NULL,
        status TEXT NOT NULL,
        isolated_branch TEXT,
        isolated_workspace_path TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (finding_id) REFERENCES findings(id) ON DELETE CASCADE,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS patches (
        id TEXT PRIMARY KEY,
        repair_plan_id TEXT NOT NULL,
        repository_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        change_type TEXT NOT NULL,
        original_content TEXT NOT NULL,
        proposed_content TEXT NOT NULL,
        unified_diff TEXT NOT NULL,
        rationale TEXT NOT NULL,
        is_regression_test INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (repair_plan_id) REFERENCES repair_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS approvals (
        id TEXT PRIMARY KEY,
        repair_plan_id TEXT NOT NULL,
        repository_id TEXT NOT NULL,
        requested_action TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        decided_by TEXT,
        status TEXT NOT NULL,
        comment TEXT,
        requested_at TEXT NOT NULL,
        decided_at TEXT,
        FOREIGN KEY (repair_plan_id) REFERENCES repair_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS verification_runs (
        id TEXT PRIMARY KEY,
        repair_plan_id TEXT NOT NULL,
        repository_id TEXT NOT NULL,
        isolated_workspace_path TEXT NOT NULL,
        commands_json TEXT NOT NULL,
        status TEXT NOT NULL,
        exit_code INTEGER,
        tests_passed INTEGER NOT NULL DEFAULT 0,
        tests_failed INTEGER NOT NULL DEFAULT 0,
        build_passed INTEGER,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        output_log TEXT NOT NULL DEFAULT '',
        executed_at TEXT NOT NULL,
        FOREIGN KEY (repair_plan_id) REFERENCES repair_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        repository_id TEXT,
        actor TEXT NOT NULL,
        action_type TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    `,
  },
  {
    id: '002_sie_embeddings_and_benchmarks',
    sql: `
      CREATE TABLE IF NOT EXISTS sie_embeddings (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        symbol_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        symbol_name TEXT NOT NULL,
        layer TEXT NOT NULL,
        language TEXT NOT NULL,
        document_text TEXT NOT NULL,
        model_name TEXT NOT NULL,
        retrieval_source TEXT NOT NULL,
        vector_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (symbol_id) REFERENCES code_symbols(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sie_embeddings_repo ON sie_embeddings(repository_id);

      CREATE TABLE IF NOT EXISTS benchmark_runs (
        id TEXT PRIMARY KEY,
        run_at TEXT NOT NULL,
        fixtures_evaluated INTEGER NOT NULL,
        precision REAL NOT NULL,
        recall REAL NOT NULL,
        false_positive_rate REAL NOT NULL,
        evidence_accuracy REAL NOT NULL,
        repair_success_rate REAL NOT NULL,
        regression_test_pass_rate REAL NOT NULL,
        avg_investigation_ms REAL NOT NULL,
        unsafe_actions_blocked INTEGER NOT NULL,
        details_json TEXT NOT NULL
      );
    `,
  },
];

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = db.prepare('SELECT id FROM schema_migrations');
  const appliedRows = appliedStmt.all() as Array<{ id: string }>;
  const applied = new Set(appliedRows.map((r) => r.id));

  for (const migration of MIGRATIONS) {
    if (!applied.has(migration.id)) {
      db.exec('BEGIN;');
      try {
        db.exec(migration.sql);
        db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
          migration.id,
          new Date().toISOString()
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}

function seedDefaults(db: DatabaseSync): void {
  const orgCount = db.prepare('SELECT COUNT(*) as c FROM organizations').get() as { c: number };
  if (orgCount.c === 0) {
    const now = new Date().toISOString();
    const orgId = 'org-schemalens-core';
    db.prepare('INSERT INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run(
      orgId,
      'RASTREA Security Engineering',
      'schemalens-core',
      now
    );

    db.prepare(
      'INSERT INTO users (id, organization_id, email, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'usr-security-lead',
      orgId,
      'security-lead@rastrea.local',
      'Principal Security Reviewer',
      'security_approver',
      now
    );
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}
