import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parse as babelParse } from '@babel/parser';
import traverseModule from '@babel/traverse';
import { getDb, newId } from '../db.ts';
import { AuditService, redactSecrets } from './safetyService.ts';
import { RepositoryService } from './repositoryService.ts';
import type { AuthLayer, CodeSymbol, Repository } from '../../shared/types.ts';

const execFileAsync = promisify(execFile);

// Handle CJS/ESM interop for @babel/traverse
const traverse =
  (traverseModule as unknown as { default?: typeof traverseModule }).default || traverseModule;

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  '.rastrea',
  '.rastrea-tmp',
  '.schemalens',
]);

const ALLOWED_EXT_LANG: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.py': 'Python',
  '.sql': 'SQL',
  '.json': 'JSON',
  '.yaml': 'YAML',
  '.yml': 'YAML',
  '.md': 'Markdown',
  '.prisma': 'Prisma',
};

const AUTH_KEYWORDS = [
  'auth',
  'role',
  'permission',
  'admin',
  'guard',
  'policy',
  'rls',
  'authorize',
  'require',
  'middleware',
  'session',
  'token',
  'jwt',
  'rbac',
  'acl',
  'can',
  'isadmin',
  'forbidden',
  '403',
  '401',
  'profile',
  'invoice',
  'delete',
  'suspend',
  'updateuser',
  'current_setting',
  'enable row level security',
  'create policy',
];

function classifyLayer(relPath: string, content: string): { layer: AuthLayer; isTest: boolean } {
  const lower = relPath.toLowerCase();
  const isTest =
    lower.includes('/tests/') ||
    lower.includes('/test/') ||
    lower.includes('__tests__') ||
    /\.(test|spec)\.(ts|tsx|js|jsx|mjs|py)$/i.test(lower);

  if (isTest) return { layer: 'test', isTest: true };
  if (lower.endsWith('.sql') || lower.includes('/db/') || lower.includes('/migrations/') || lower.endsWith('.prisma')) {
    return { layer: 'database', isTest: false };
  }
  if (lower.includes('middleware')) return { layer: 'middleware', isTest: false };
  if (lower.includes('/auth/') || lower.includes('roles.') || lower.includes('permissions.')) {
    return { layer: 'auth_service', isTest: false };
  }
  if (
    lower.endsWith('.tsx') ||
    lower.endsWith('.jsx') ||
    lower.includes('/components/') ||
    lower.includes('/pages/') ||
    lower.includes('/frontend/') ||
    lower.includes('/client/')
  ) {
    return { layer: 'frontend', isTest: false };
  }
  if (
    lower.includes('/server/') ||
    lower.includes('/routes/') ||
    lower.includes('/api/') ||
    lower.includes('/controllers/') ||
    content.includes('app.get(') ||
    content.includes('app.post(') ||
    content.includes('router.') ||
    content.includes('@router.')
  ) {
    return { layer: 'backend', isTest: false };
  }
  if (lower.endsWith('.json') || lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    return { layer: 'config', isTest: false };
  }
  return { layer: 'backend', isTest: false };
}

function isAuthRelevantText(name: string, excerpt: string): boolean {
  const combined = `${name} ${excerpt}`.toLowerCase();
  return AUTH_KEYWORDS.some((kw) => combined.includes(kw));
}

function sliceLines(lines: string[], startLine: number, endLine: number): string {
  const s = Math.max(1, startLine);
  const e = Math.min(lines.length, Math.max(s, endLine));
  return redactSecrets(lines.slice(s - 1, e).join('\n'));
}

function extractJsTsSymbols(
  content: string,
  filePath: string,
  layer: AuthLayer,
  language: string
): Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> {
  const lines = content.split(/\r?\n/);
  const symbols: Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> = [];

  try {
    const ast = babelParse(content, {
      sourceType: 'unambiguous',
      plugins: ['typescript', 'jsx', 'decorators-legacy'],
      errorRecovery: true,
    });

    traverse(ast, {
      FunctionDeclaration(nodePath) {
        const node = nodePath.node;
        const name = node.id?.name;
        if (!name || !node.loc) return;
        const startLine = node.loc.start.line;
        const endLine = node.loc.end.line;
        const excerpt = sliceLines(lines, startLine, Math.min(endLine, startLine + 45));
        symbols.push({
          filePath,
          symbolName: name,
          symbolKind: 'function',
          layer,
          language,
          startLine,
          endLine,
          signature: lines[startLine - 1]?.trim() || `function ${name}`,
          excerpt,
          authRelevant: isAuthRelevantText(name, excerpt),
        });
      },
      VariableDeclarator(nodePath) {
        const node = nodePath.node;
        if (node.id.type !== 'Identifier' || !node.loc) return;
        const initType = node.init?.type;
        if (
          initType === 'ArrowFunctionExpression' ||
          initType === 'FunctionExpression' ||
          node.id.name.toUpperCase() === node.id.name
        ) {
          const name = node.id.name;
          const startLine = node.loc.start.line;
          const endLine = node.loc.end.line;
          const excerpt = sliceLines(lines, startLine, Math.min(endLine, startLine + 35));
          symbols.push({
            filePath,
            symbolName: name,
            symbolKind: initType?.includes('Function') ? 'function' : 'constant',
            layer,
            language,
            startLine,
            endLine,
            signature: lines[startLine - 1]?.trim() || name,
            excerpt,
            authRelevant: isAuthRelevantText(name, excerpt),
          });
        }
      },
      ClassDeclaration(nodePath) {
        const node = nodePath.node;
        const name = node.id?.name;
        if (!name || !node.loc) return;
        const startLine = node.loc.start.line;
        const endLine = node.loc.end.line;
        const excerpt = sliceLines(lines, startLine, Math.min(endLine, startLine + 45));
        symbols.push({
          filePath,
          symbolName: name,
          symbolKind: 'class',
          layer,
          language,
          startLine,
          endLine,
          signature: lines[startLine - 1]?.trim() || `class ${name}`,
          excerpt,
          authRelevant: isAuthRelevantText(name, excerpt),
        });
      },
    });
  } catch {
    // Fallback module symbol if AST recovery hits unexpected syntax
  }

  // Also capture top-level Express/test calls if no symbols were captured (e.g. test files)
  if (symbols.length === 0 && lines.length > 0) {
    const excerpt = sliceLines(lines, 1, Math.min(lines.length, 60));
    symbols.push({
      filePath,
      symbolName: path.basename(filePath),
      symbolKind: 'module',
      layer,
      language,
      startLine: 1,
      endLine: lines.length,
      signature: path.basename(filePath),
      excerpt,
      authRelevant: isAuthRelevantText(filePath, excerpt),
    });
  }

  return symbols;
}

function extractSqlSymbols(
  content: string,
  filePath: string
): Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> {
  const lines = content.split(/\r?\n/);
  const symbols: Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const policyMatch = line.match(/CREATE\s+POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)/i);
    if (policyMatch) {
      let end = i + 1;
      while (end < lines.length && !lines[end - 1].includes(';')) {
        end++;
      }
      const excerpt = sliceLines(lines, i + 1, end);
      symbols.push({
        filePath,
        symbolName: policyMatch[1],
        symbolKind: 'rls_policy',
        layer: 'database',
        language: 'SQL',
        startLine: i + 1,
        endLine: end,
        signature: `CREATE POLICY ${policyMatch[1]} ON ${policyMatch[2]}`,
        excerpt,
        authRelevant: true,
      });
    }

    const tableMatch = line.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)/i);
    if (tableMatch) {
      let end = i + 1;
      while (end < lines.length && !lines[end - 1].includes(';')) {
        end++;
      }
      const excerpt = sliceLines(lines, i + 1, end);
      symbols.push({
        filePath,
        symbolName: tableMatch[1],
        symbolKind: 'db_table',
        layer: 'database',
        language: 'SQL',
        startLine: i + 1,
        endLine: end,
        signature: `CREATE TABLE ${tableMatch[1]}`,
        excerpt,
        authRelevant: true,
      });
    }

    const rlsEnableMatch = line.match(/ALTER\s+TABLE\s+([a-zA-Z0-9_]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
    if (rlsEnableMatch) {
      symbols.push({
        filePath,
        symbolName: `${rlsEnableMatch[1]}_rls_enabled`,
        symbolKind: 'rls_setting',
        layer: 'database',
        language: 'SQL',
        startLine: i + 1,
        endLine: i + 1,
        signature: line.trim(),
        excerpt: line.trim(),
        authRelevant: true,
      });
    }
  }

  return symbols;
}

function extractPythonSymbols(
  content: string,
  filePath: string,
  layer: AuthLayer
): Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> {
  const lines = content.split(/\r?\n/);
  const symbols: Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> = [];

  for (let i = 0; i < lines.length; i++) {
    const defMatch = lines[i].match(/^\s*(?:async\s+)?def\s+([a-zA-Z0-9_]+)\s*\(/);
    const classMatch = lines[i].match(/^\s*class\s+([a-zA-Z0-9_]+)/);
    if (defMatch || classMatch) {
      const name = (defMatch || classMatch)![1];
      const startLine = Math.max(1, i); // include decorator above if present
      const endLine = Math.min(lines.length, i + 20);
      const excerpt = sliceLines(lines, startLine, endLine);
      symbols.push({
        filePath,
        symbolName: name,
        symbolKind: defMatch ? 'function' : 'class',
        layer,
        language: 'Python',
        startLine: i + 1,
        endLine,
        signature: lines[i].trim(),
        excerpt,
        authRelevant: isAuthRelevantText(name, excerpt),
      });
    }
  }
  return symbols;
}

function detectFrameworks(repoRoot: string, files: Array<{ filePath: string; content: string }>): string[] {
  const frameworks = new Set<string>();
  const pkgFile = files.find((f) => f.filePath === 'package.json');
  if (pkgFile) {
    try {
      const pkg = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (allDeps.react) frameworks.add('React');
      if (allDeps.next) frameworks.add('Next.js');
      if (allDeps.express) frameworks.add('Express');
      if (allDeps.fastify) frameworks.add('Fastify');
      if (allDeps.vitest) frameworks.add('Vitest');
      if (allDeps.jest) frameworks.add('Jest');
    } catch {
      // ignore invalid json
    }
  }

  for (const f of files) {
    if (f.filePath.endsWith('.tsx') || f.filePath.endsWith('.jsx')) frameworks.add('React');
    if (f.content.includes('ENABLE ROW LEVEL SECURITY') || f.content.includes('CREATE POLICY')) {
      frameworks.add('PostgreSQL RLS');
    }
    if (f.content.includes('node:test')) frameworks.add('Node Test Runner');
    if (f.content.includes('fastapi') || f.content.includes('APIRouter')) frameworks.add('FastAPI');
    if (f.content.includes('express.Router') || f.content.includes('req.user')) frameworks.add('Express');
  }

  if (fs.existsSync(path.join(repoRoot, 'tsconfig.json'))) {
    frameworks.add('TypeScript');
  }

  return Array.from(frameworks);
}

function walkFiles(dir: string, root: string, out: string[] = []): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, root, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXT_LANG[ext]) {
        out.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    }
  }
  return out;
}

export const IndexingService = {
  async indexRepository(repositoryId: string): Promise<Repository> {
    const repo = RepositoryService.getById(repositoryId);
    if (!repo) {
      throw new Error(`Repository not found: ${repositoryId}`);
    }
    if (!fs.existsSync(repo.localPath)) {
      throw new Error(`Repository path missing on disk: ${repo.localPath}`);
    }

    const db = getDb();
    db.prepare('UPDATE repositories SET indexing_status = ?, indexing_progress = ? WHERE id = ?').run(
      'indexing',
      15,
      repositoryId
    );

    const relFiles = walkFiles(repo.localPath, repo.localPath);
    const loadedFiles: Array<{
      filePath: string;
      language: string;
      layer: AuthLayer;
      isTest: boolean;
      content: string;
      lineCount: number;
      byteSize: number;
      sha256: string;
    }> = [];

    const languageSet = new Set<string>();
    let totalLines = 0;

    for (const relPath of relFiles) {
      const fullPath = path.join(repo.localPath, relPath);
      const stat = fs.statSync(fullPath);
      if (stat.size > 512 * 1024) continue; // skip huge generated bundles

      const content = fs.readFileSync(fullPath, 'utf8');
      const ext = path.extname(relPath).toLowerCase();
      const language = ALLOWED_EXT_LANG[ext] || 'Text';
      if (language !== 'JSON' && language !== 'Markdown') {
        languageSet.add(language);
      }

      const lineCount = content.split(/\r?\n/).length;
      if (language !== 'JSON' && language !== 'Markdown') {
        totalLines += lineCount;
      }

      const { layer, isTest } = classifyLayer(relPath, content);
      const sha256 = crypto.createHash('sha256').update(content).digest('hex');

      loadedFiles.push({
        filePath: relPath,
        language,
        layer,
        isTest,
        content,
        lineCount,
        byteSize: stat.size,
        sha256,
      });
    }

    let commitHash = 'workspace-snapshot';
    try {
      const { stdout } = await execFileAsync('git', ['-C', repo.localPath, 'rev-parse', 'HEAD']);
      if (stdout.trim()) commitHash = stdout.trim().slice(0, 12);
    } catch {
      // non-git fixture snapshot hash
      commitHash = crypto
        .createHash('sha256')
        .update(loadedFiles.map((f) => `${f.filePath}:${f.sha256}`).join('|'))
        .digest('hex')
        .slice(0, 12);
    }

    const versionId = newId('ver');
    const now = new Date().toISOString();
    const frameworks = detectFrameworks(repo.localPath, loadedFiles);

    db.exec('BEGIN;');
    try {
      // Clear previous index records for clean re-index
      db.prepare('DELETE FROM sie_embeddings WHERE repository_id = ?').run(repositoryId);
      db.prepare('DELETE FROM code_symbols WHERE repository_id = ?').run(repositoryId);
      db.prepare('DELETE FROM indexed_files WHERE repository_id = ?').run(repositoryId);

      db.prepare(
        `INSERT INTO repository_versions (id, repository_id, commit_hash, branch_name, indexed_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(versionId, repositoryId, commitHash, repo.defaultBranch, now);

      const insertFile = db.prepare(
        `INSERT INTO indexed_files (id, repository_id, version_id, file_path, language, layer, line_count, byte_size, sha256, is_test)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertSymbol = db.prepare(
        `INSERT INTO code_symbols (id, repository_id, file_id, file_path, symbol_name, symbol_kind, layer, language, start_line, end_line, signature, excerpt, auth_relevant)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const file of loadedFiles) {
        const fileId = newId('fil');
        insertFile.run(
          fileId,
          repositoryId,
          versionId,
          file.filePath,
          file.language,
          file.layer,
          file.lineCount,
          file.byteSize,
          file.sha256,
          file.isTest ? 1 : 0
        );

        let extracted: Array<Omit<CodeSymbol, 'id' | 'repositoryId' | 'fileId'>> = [];
        if (file.language === 'TypeScript' || file.language === 'JavaScript') {
          extracted = extractJsTsSymbols(file.content, file.filePath, file.layer, file.language);
        } else if (file.language === 'SQL') {
          extracted = extractSqlSymbols(file.content, file.filePath);
        } else if (file.language === 'Python') {
          extracted = extractPythonSymbols(file.content, file.filePath, file.layer);
        }

        for (const sym of extracted) {
          insertSymbol.run(
            newId('sym'),
            repositoryId,
            fileId,
            sym.filePath,
            sym.symbolName,
            sym.symbolKind,
            sym.layer,
            sym.language,
            sym.startLine,
            sym.endLine,
            redactSecrets(sym.signature),
            redactSecrets(sym.excerpt),
            sym.authRelevant ? 1 : 0
          );
        }
      }

      db.prepare(
        `UPDATE repositories
         SET indexing_status = ?, indexing_progress = ?, total_files = ?, relevant_lines = ?,
             languages_json = ?, frameworks_json = ?, last_indexed_at = ?
         WHERE id = ?`
      ).run(
        'indexed',
        100,
        loadedFiles.length,
        totalLines,
        JSON.stringify(Array.from(languageSet)),
        JSON.stringify(frameworks),
        now,
        repositoryId
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      db.prepare('UPDATE repositories SET indexing_status = ? WHERE id = ?').run(
        'failed',
        repositoryId
      );
      throw err;
    }

    AuditService.log({
      repositoryId,
      actor: 'IndexingService',
      actionType: 'index_repository',
      resourceType: 'repository',
      resourceId: repositoryId,
      decision: 'allowed',
      details: `Indexed ${loadedFiles.length} files (${totalLines} source lines) at snapshot ${commitHash}`,
    });

    return RepositoryService.getById(repositoryId)!;
  },
};
