import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { getDb, newId } from '../db.ts';
import { AuditService, resolveConfinedPath, validateSafeRepoUrl } from './safetyService.ts';
import type { Repository, RepositoryVersion, IndexedFile, CodeSymbol } from '../../shared/types.ts';

const execFileAsync = promisify(execFile);

const REPOS_BASE_DIR = path.resolve(process.cwd(), '.rastrea', 'repos');
const FIXTURES_DIR = path.resolve(process.cwd(), 'fixtures');

function mapRepositoryRow(row: Record<string, unknown>): Repository {
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    name: String(row.name),
    description: String(row.description),
    sourceType: row.source_type as Repository['sourceType'],
    sourceUrl: row.source_url ? String(row.source_url) : null,
    localPath: String(row.local_path),
    defaultBranch: String(row.default_branch),
    isSyntheticFixture: Boolean(row.is_synthetic_fixture),
    indexingStatus: row.indexing_status as Repository['indexingStatus'],
    indexingProgress: Number(row.indexing_progress),
    totalFiles: Number(row.total_files),
    relevantLines: Number(row.relevant_lines),
    languages: JSON.parse(String(row.languages_json || '[]')),
    frameworks: JSON.parse(String(row.frameworks_json || '[]')),
    sieIndexedCount: Number(row.sie_indexed_count),
    lastIndexedAt: row.last_indexed_at ? String(row.last_indexed_at) : null,
    createdAt: String(row.created_at),
  };
}

export const DEMO_FIXTURE_SPECS = [
  {
    id: 'repo-demo-1',
    folder: 'demo1-missing-backend-auth',
    name: 'SentinelOps Admin Portal (Demo 1)',
    description:
      'Synthetic competition fixture: Frontend restricts user deletion/suspension to admin role, while backend DELETE/POST endpoints lack role enforcement.',
  },
  {
    id: 'repo-demo-2',
    folder: 'demo2-conflicting-db-policy',
    name: 'VaultLedger Billing Service (Demo 2)',
    description:
      'Synthetic competition fixture: Backend API enforces strict invoice ownership, while PostgreSQL RLS migration includes an over-permissive FOR ALL USING (true) policy.',
  },
  {
    id: 'repo-demo-3',
    folder: 'demo3-privilege-escalation',
    name: 'PulseHR Employee Directory (Demo 3)',
    description:
      'Synthetic competition fixture: Profile update endpoint spreads untrusted request body directly into user repository update, enabling self-service role escalation.',
  },
];

export const RepositoryService = {
  ensureDemoFixturesRegistered(): Repository[] {
    const db = getDb();
    const now = new Date().toISOString();
    const registered: Repository[] = [];

    for (const spec of DEMO_FIXTURE_SPECS) {
      const fixturePath = path.join(FIXTURES_DIR, spec.folder);
      if (!fs.existsSync(fixturePath)) continue;

      const existing = db.prepare('SELECT * FROM repositories WHERE id = ?').get(spec.id) as
        | Record<string, unknown>
        | undefined;

      if (!existing) {
        db.prepare(
          `INSERT INTO repositories (
            id, organization_id, name, description, source_type, source_url,
            local_path, default_branch, is_synthetic_fixture, indexing_status,
            indexing_progress, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          spec.id,
          'org-rastrea-core',
          spec.name,
          spec.description,
          'local_fixture',
          null,
          fixturePath,
          'main',
          1,
          'pending',
          0,
          now
        );

        AuditService.log({
          repositoryId: spec.id,
          actor: 'SystemBootstrap',
          actionType: 'register_fixture_repository',
          resourceType: 'repository',
          resourceId: spec.id,
          decision: 'allowed',
          details: `Registered synthetic competition fixture ${spec.name} at ${spec.folder}`,
        });
      }

      const row = db.prepare('SELECT * FROM repositories WHERE id = ?').get(spec.id) as Record<
        string,
        unknown
      >;
      registered.push(mapRepositoryRow(row));
    }

    return registered;
  },

  list(): Repository[] {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM repositories ORDER BY is_synthetic_fixture DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapRepositoryRow);
  },

  getById(id: string): Repository | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM repositories WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? mapRepositoryRow(row) : null;
  },

  async connectGitRepository(rawUrl: string, customName?: string): Promise<Repository> {
    const parsedUrl = validateSafeRepoUrl(rawUrl);
    fs.mkdirSync(REPOS_BASE_DIR, { recursive: true });

    const repoId = newId('repo');
    const derivedName =
      customName?.trim() ||
      parsedUrl.pathname
        .split('/')
        .filter(Boolean)
        .pop()
        ?.replace(/\.git$/i, '') ||
      'git-repository';

    const destDir = resolveConfinedPath(REPOS_BASE_DIR, repoId);

    await execFileAsync(
      'git',
      ['clone', '--depth', '1', '--single-branch', '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '--', parsedUrl.toString(), destDir],
      {
        timeout: 45000,
        maxBuffer: 1024 * 1024 * 4,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'https' },
      }
    );

    let branchName = 'main';
    try {
      const { stdout } = await execFileAsync('git', ['-C', destDir, 'rev-parse', '--abbrev-ref', 'HEAD']);
      if (stdout.trim()) branchName = stdout.trim();
    } catch {
      // keep default
    }

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO repositories (
        id, organization_id, name, description, source_type, source_url,
        local_path, default_branch, is_synthetic_fixture, indexing_status,
        indexing_progress, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      repoId,
      'org-rastrea-core',
      derivedName,
      `External Git repository cloned from ${parsedUrl.origin}${parsedUrl.pathname}`,
      'git',
      parsedUrl.toString(),
      destDir,
      branchName,
      0,
      'pending',
      0,
      now
    );

    AuditService.log({
      repositoryId: repoId,
      actor: 'Principal Security Reviewer',
      actionType: 'connect_git_repository',
      resourceType: 'repository',
      resourceId: repoId,
      decision: 'allowed',
      details: `Cloned external Git repository ${parsedUrl.toString()}`,
    });

    return this.getById(repoId)!;
  },

  uploadZipRepository(zipBuffer: Buffer, repoName: string): Repository {
    fs.mkdirSync(REPOS_BASE_DIR, { recursive: true });
    const repoId = newId('repo');
    const destDir = resolveConfinedPath(REPOS_BASE_DIR, repoId);
    fs.mkdirSync(destDir, { recursive: true });

    const zip = new AdmZip(zipBuffer);
    const entries = zip.getEntries();
    if (entries.length > 5000) {
      fs.rmSync(destDir, { recursive: true, force: true });
      throw new Error('ZIP archive exceeds maximum allowed file entries (5000).');
    }

    let totalUncompressed = 0;
    const maxUncompressed = 100 * 1024 * 1024;
    for (const entry of entries) {
      const normalizedEntry = entry.entryName.replace(/\\/g, '/');
      if (
        normalizedEntry.includes('node_modules/') ||
        normalizedEntry.includes('.git/') ||
        normalizedEntry.startsWith('/')
      ) {
        continue;
      }
      const targetPath = resolveConfinedPath(destDir, normalizedEntry);
      if (entry.isDirectory) {
        fs.mkdirSync(targetPath, { recursive: true });
      } else {
        const data = entry.getData();
        totalUncompressed += data.length;
        if (totalUncompressed > maxUncompressed) {
          fs.rmSync(destDir, { recursive: true, force: true });
          throw new Error('ZIP archive exceeds 100MB uncompressed size limit.');
        }
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, data);
      }
    }

    // If zip had a single top-level folder, keep destDir or unwrap cleanly
    const topEntries = fs.readdirSync(destDir);
    let effectivePath = destDir;
    if (topEntries.length === 1) {
      const candidate = path.join(destDir, topEntries[0]);
      if (fs.lstatSync(candidate).isDirectory()) {
        effectivePath = candidate;
      }
    }

    const db = getDb();
    const now = new Date().toISOString();
    const cleanName = path.basename(repoName || 'uploaded-repo').replace(/\.zip$/i, '').trim() || 'Uploaded Repository';

    db.prepare(
      `INSERT INTO repositories (
        id, organization_id, name, description, source_type, source_url,
        local_path, default_branch, is_synthetic_fixture, indexing_status,
        indexing_progress, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      repoId,
      'org-rastrea-core',
      cleanName,
      `Local archive uploaded and extracted into isolated repository store`,
      'zip',
      null,
      effectivePath,
      'main',
      0,
      'pending',
      0,
      now
    );

    AuditService.log({
      repositoryId: repoId,
      actor: 'Principal Security Reviewer',
      actionType: 'upload_zip_repository',
      resourceType: 'repository',
      resourceId: repoId,
      decision: 'allowed',
      details: `Extracted ZIP archive for "${cleanName}" (${entries.length} entries inspected)`,
    });

    return this.getById(repoId)!;
  },

  getDetails(repositoryId: string): {
    repository: Repository;
    versions: RepositoryVersion[];
    files: IndexedFile[];
    symbols: CodeSymbol[];
  } | null {
    const repository = this.getById(repositoryId);
    if (!repository) return null;

    const db = getDb();
    const versionRows = db
      .prepare('SELECT * FROM repository_versions WHERE repository_id = ? ORDER BY indexed_at DESC')
      .all(repositoryId) as Array<Record<string, unknown>>;

    const fileRows = db
      .prepare('SELECT * FROM indexed_files WHERE repository_id = ? ORDER BY file_path ASC')
      .all(repositoryId) as Array<Record<string, unknown>>;

    const symbolRows = db
      .prepare(
        'SELECT * FROM code_symbols WHERE repository_id = ? ORDER BY auth_relevant DESC, file_path ASC, start_line ASC'
      )
      .all(repositoryId) as Array<Record<string, unknown>>;

    return {
      repository,
      versions: versionRows.map((v) => ({
        id: String(v.id),
        repositoryId: String(v.repository_id),
        commitHash: String(v.commit_hash),
        branchName: String(v.branch_name),
        indexedAt: String(v.indexed_at),
      })),
      files: fileRows.map((f) => ({
        id: String(f.id),
        repositoryId: String(f.repository_id),
        versionId: String(f.version_id),
        filePath: String(f.file_path),
        language: String(f.language),
        layer: f.layer as IndexedFile['layer'],
        lineCount: Number(f.line_count),
        byteSize: Number(f.byte_size),
        sha256: String(f.sha256),
        isTest: Boolean(f.is_test),
      })),
      symbols: symbolRows.map((s) => ({
        id: String(s.id),
        repositoryId: String(s.repository_id),
        fileId: String(s.file_id),
        filePath: String(s.file_path),
        symbolName: String(s.symbol_name),
        symbolKind: String(s.symbol_kind),
        layer: s.layer as CodeSymbol['layer'],
        language: String(s.language),
        startLine: Number(s.start_line),
        endLine: Number(s.end_line),
        signature: String(s.signature),
        excerpt: String(s.excerpt),
        authRelevant: Boolean(s.auth_relevant),
      })),
    };
  },
};
