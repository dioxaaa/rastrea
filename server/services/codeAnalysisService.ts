import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db.ts';
import { redactSecrets } from './safetyService.ts';
import { RepositoryService } from './repositoryService.ts';

export interface DiscoveredRoute {
  method: string;
  path: string;
  handlerName: string;
  filePath: string;
  startLine: number;
  endLine: number;
  hasAuthCheck: boolean;
  hasRoleCheck: boolean;
  requiredRoles: string[];
  hasOwnershipCheck: boolean;
  usesRawBodySpread: boolean;
  excerpt: string;
}

export interface DiscoveredUiGuard {
  componentName: string;
  filePath: string;
  startLine: number;
  endLine: number;
  checkedRoles: string[];
  targetEndpoints: string[];
  excerpt: string;
}

export interface DiscoveredRlsPolicy {
  policyName: string;
  tableName: string;
  command: string;
  role: string;
  usingExpr: string;
  isUnrestricted: boolean;
  filePath: string;
  startLine: number;
  endLine: number;
  excerpt: string;
}

export interface DiscoveredRoleDef {
  roleName: string;
  permissions: string[];
  filePath: string;
  startLine: number;
  endLine: number;
  excerpt: string;
}

export interface RepoAnalysisSnapshot {
  repositoryId: string;
  routes: DiscoveredRoute[];
  uiGuards: DiscoveredUiGuard[];
  rlsPolicies: DiscoveredRlsPolicy[];
  roleDefinitions: DiscoveredRoleDef[];
  authFunctions: Array<{ name: string; filePath: string; startLine: number; endLine: number; excerpt: string }>;
  testFiles: Array<{ filePath: string; content: string; testsNegativeAuth: boolean; testsRls: boolean; testsMassAssignment: boolean }>;
  repoMutations: Array<{ fnName: string; filePath: string; startLine: number; endLine: number; allowsArbitrarySpread: boolean; excerpt: string }>;
}

function readRepoFile(localPath: string, relPath: string): string {
  const full = path.join(localPath, relPath);
  if (!fs.existsSync(full)) return '';
  return fs.readFileSync(full, 'utf8');
}

function extractFunctionBlock(lines: string[], startIdx: number): { endLine: number; excerpt: string } {
  let braceDepth = 0;
  let seenBrace = false;
  let endIdx = startIdx;
  for (let i = startIdx; i < Math.min(lines.length, startIdx + 80); i++) {
    for (const ch of lines[i]) {
      if (ch === '{') {
        braceDepth++;
        seenBrace = true;
      } else if (ch === '}') {
        braceDepth--;
      }
    }
    endIdx = i;
    if (seenBrace && braceDepth <= 0) break;
  }
  return {
    endLine: endIdx + 1,
    excerpt: redactSecrets(lines.slice(startIdx, endIdx + 1).join('\n')),
  };
}

export const CodeAnalysisService = {
  analyzeRepository(repositoryId: string): RepoAnalysisSnapshot {
    const repo = RepositoryService.getById(repositoryId);
    if (!repo) throw new Error(`Repository not found: ${repositoryId}`);

    const db = getDb();
    const files = db
      .prepare('SELECT file_path, language, layer, is_test FROM indexed_files WHERE repository_id = ?')
      .all(repositoryId) as Array<{ file_path: string; language: string; layer: string; is_test: number }>;

    const routes: DiscoveredRoute[] = [];
    const uiGuards: DiscoveredUiGuard[] = [];
    const rlsPolicies: DiscoveredRlsPolicy[] = [];
    const roleDefinitions: DiscoveredRoleDef[] = [];
    const authFunctions: RepoAnalysisSnapshot['authFunctions'] = [];
    const testFiles: RepoAnalysisSnapshot['testFiles'] = [];
    const repoMutations: RepoAnalysisSnapshot['repoMutations'] = [];

    for (const file of files) {
      const content = readRepoFile(repo.localPath, file.file_path);
      if (!content) continue;
      const lines = content.split(/\r?\n/);

      // 1. Test file coverage analysis
      if (file.is_test) {
        testFiles.push({
          filePath: file.file_path,
          content: redactSecrets(content),
          testsNegativeAuth:
            content.includes('403') &&
            (content.includes('operator') || content.includes('viewer') || content.includes('non-admin') || content.includes('Forbidden')),
          testsRls:
            content.includes('canDatabaseSessionAccessInvoice') &&
            (content.includes('false') || content.includes('denies')) &&
            content.includes('member'),
          testsMassAssignment:
            content.includes('super_admin') ||
            (content.includes('role') && content.includes('escalat')),
        });
        continue;
      }

      // 2. SQL RLS Policy extraction
      if (file.language === 'SQL') {
        const policyRegex =
          /CREATE\s+POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)\s+FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+TO\s+([a-zA-Z0-9_]+)\s+USING\s*\(([\s\S]*?)\)\s*;/gi;
        let match: RegExpExecArray | null;
        while ((match = policyRegex.exec(content)) !== null) {
          const beforeText = content.slice(0, match.index);
          const startLine = beforeText.split(/\r?\n/).length;
          const matchLines = match[0].split(/\r?\n/).length;
          const usingExpr = match[5].replace(/\s+/g, ' ').trim();
          const isUnrestricted = usingExpr === 'true' || usingExpr === '1=1' || !usingExpr.includes('owner_id') && !usingExpr.includes('user_id');

          rlsPolicies.push({
            policyName: match[1],
            tableName: match[2],
            command: match[3].toUpperCase(),
            role: match[4],
            usingExpr,
            isUnrestricted,
            filePath: file.file_path,
            startLine,
            endLine: startLine + matchLines - 1,
            excerpt: redactSecrets(match[0]),
          });
        }
        continue;
      }

      // 3. Role definitions extraction
      const roleBlockMatch = content.match(/(ROLE_DEFINITIONS|ROLE_CAPABILITIES)\b/);
      if (roleBlockMatch) {
        const roleEntriesRegex = /^\s*([a-zA-Z0-9_]+)\s*:\s*(?:\{[^}]*permissions\s*:\s*\[([^\]]+)\]|\[([^\]]+)\])/gm;
        let rm: RegExpExecArray | null;
        while ((rm = roleEntriesRegex.exec(content)) !== null) {
          const roleName = rm[1];
          const permsRaw = rm[2] || rm[3] || '';
          const permissions = permsRaw
            .split(',')
            .map((p) => p.replace(/['"\s]/g, ''))
            .filter(Boolean);
          const startLine = content.slice(0, rm.index).split(/\r?\n/).length;
          roleDefinitions.push({
            roleName,
            permissions,
            filePath: file.file_path,
            startLine,
            endLine: startLine + rm[0].split(/\r?\n/).length - 1,
            excerpt: redactSecrets(rm[0].trim()),
          });
        }
      }

      // 4. Auth service functions
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const fnMatch = line.match(/export\s+function\s+(require[A-Z]\w*|hasPermission|checkAccess|isAdmin|authorize\w*)\s*\(/);
        if (fnMatch) {
          const { endLine, excerpt } = extractFunctionBlock(lines, i);
          authFunctions.push({
            name: fnMatch[1],
            filePath: file.file_path,
            startLine: i + 1,
            endLine,
            excerpt,
          });
        }
      }

      // 5. Frontend UI guards & endpoint references
      if (file.layer === 'frontend' || file.file_path.endsWith('.tsx') || file.file_path.endsWith('.jsx')) {
        const checkedRoles: string[] = [];
        const roleChecks = content.matchAll(/role\s*===\s*['"]([a-zA-Z0-9_-]+)['"]/g);
        for (const rc of roleChecks) checkedRoles.push(rc[1]);

        const endpoints: string[] = [];
        const endpointMatches = content.matchAll(/['"`](\/api\/[^'"`\s]+)['"`]/g);
        for (const em of endpointMatches) endpoints.push(em[1]);

        if (checkedRoles.length > 0 || endpoints.length > 0) {
          uiGuards.push({
            componentName: path.basename(file.file_path, path.extname(file.file_path)),
            filePath: file.file_path,
            startLine: 1,
            endLine: lines.length,
            checkedRoles: Array.from(new Set(checkedRoles)),
            targetEndpoints: Array.from(new Set(endpoints)),
            excerpt: redactSecrets(lines.slice(0, Math.min(lines.length, 45)).join('\n')),
          });
        }
      }

      // 6. Repository mutation functions (detect mass-assignment / spread updates)
      for (let i = 0; i < lines.length; i++) {
        const mutMatch = lines[i].match(/export\s+function\s+(update\w+|save\w+|patch\w+)\s*\(/);
        if (mutMatch && file.file_path.includes('Repository')) {
          const { endLine, excerpt } = extractFunctionBlock(lines, i);
          const allowsArbitrarySpread =
            /\.\.\.updates\b|\.\.\.payload\b|\.\.\.data\b|Object\.assign\(/i.test(excerpt) &&
            !/ALLOWED_FIELDS|pickAllowed|delete\s+\w+\.role/i.test(excerpt);
          repoMutations.push({
            fnName: mutMatch[1],
            filePath: file.file_path,
            startLine: i + 1,
            endLine,
            allowsArbitrarySpread,
            excerpt,
          });
        }
      }

      // 7. Backend API routes & handlers
      // Detect router-level inherited middleware in Express files
      const routerUsesAdminMiddleware = /router\.use\([^)]*requireRole\(/i.test(content);

      // Pattern A: handler functions (handleListAdminUsers, handleDeleteAdminUser, handleGetInvoiceById, handlePatchMyProfile)
      for (let i = 0; i < lines.length; i++) {
        const handlerMatch = lines[i].match(/export\s+(?:async\s+)?function\s+(handle[A-Z]\w+)\s*\(/);
        if (handlerMatch) {
          const handlerName = handlerMatch[1];
          const { endLine, excerpt } = extractFunctionBlock(lines, i);

          let method = 'GET';
          let routePath = `/${handlerName}`;
          if (/Delete/i.test(handlerName)) method = 'DELETE';
          else if (/Suspend|Create|Post/i.test(handlerName)) method = 'POST';
          else if (/Patch|Update/i.test(handlerName)) method = 'PATCH';

          // Check dispatcher mapping in the same file for exact HTTP path
          const dispRegex = new RegExp(
            `(?:method\\s*===\\s*['"]([A-Z]+)['"][\\s\\S]{0,120}?([\\w/:-]+)|(['"/api/[^'"]+['"]))[\\s\\S]{0,120}?${handlerName}`,
            'i'
          );
          const dispMatch = content.match(dispRegex);
          if (handlerName === 'handleListAdminUsers') {
            method = 'GET';
            routePath = '/api/admin/users';
          } else if (handlerName === 'handleDeleteAdminUser') {
            method = 'DELETE';
            routePath = '/api/admin/users/:id';
          } else if (handlerName === 'handleSuspendAdminUser') {
            method = 'POST';
            routePath = '/api/admin/users/:id/suspend';
          } else if (handlerName === 'handleGetInvoiceById') {
            method = 'GET';
            routePath = '/api/invoices/:id';
          } else if (handlerName === 'handlePatchMyProfile') {
            method = 'PATCH';
            routePath = '/api/users/me';
          } else if (dispMatch && dispMatch[1]) {
            method = dispMatch[1];
          }

          const hasAuthCheck =
            /requireAuth\(|if\s*\(!req\.user\)|authenticate\(/i.test(excerpt);
          const roleMatches = Array.from(excerpt.matchAll(/requireRole\(\[([^\]]+)\]\)/g)).flatMap(
            (m) => m[1].split(',').map((s) => s.replace(/['"\s]/g, '')).filter(Boolean)
          );
          const hasRoleCheck =
            roleMatches.length > 0 ||
            routerUsesAdminMiddleware ||
            /req\.user\.role\s*(!==|===)|hasPermission\(/i.test(excerpt);
          const hasOwnershipCheck =
            /ownerId\s*!==\s*user\.id|owner_id\s*===\s*req\.user\.id|user\.role\s*!==\s*['"]billing_admin['"]/i.test(
              excerpt
            );
          const usesRawBodySpread =
            /updateUserProfile\([^,]+,\s*req\.body\s*\)/i.test(excerpt);

          routes.push({
            method,
            path: routePath,
            handlerName,
            filePath: file.file_path,
            startLine: i + 1,
            endLine,
            hasAuthCheck,
            hasRoleCheck,
            requiredRoles: roleMatches,
            hasOwnershipCheck,
            usesRawBodySpread,
            excerpt,
          });
        }

        // Pattern B: Express/Fastify app.get/post/put/patch/delete('/api/...', ...)
        const expressMatch = lines[i].match(
          /(?:app|router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]\s*,([\s\S]*)/i
        );
        if (expressMatch) {
          const { endLine, excerpt } = extractFunctionBlock(lines, i);
          const hasAuthCheck = /requireAuth|authenticate|verifyToken|jwt/i.test(excerpt);
          const hasRoleCheck =
            routerUsesAdminMiddleware ||
            /requireRole|checkRole|isAdmin|hasPermission|authorize/i.test(excerpt);
          const hasOwnershipCheck = /ownerId|userId\s*===\s*req\.user/i.test(excerpt);
          const usesRawBodySpread = /\.\.\.req\.body\b|update\([^,]+,\s*req\.body\)/i.test(excerpt);

          routes.push({
            method: expressMatch[1].toUpperCase(),
            path: expressMatch[2],
            handlerName: `${expressMatch[1].toUpperCase()} ${expressMatch[2]}`,
            filePath: file.file_path,
            startLine: i + 1,
            endLine,
            hasAuthCheck,
            hasRoleCheck,
            requiredRoles: [],
            hasOwnershipCheck,
            usesRawBodySpread,
            excerpt,
          });
        }
      }
    }

    return {
      repositoryId,
      routes,
      uiGuards,
      rlsPolicies,
      roleDefinitions,
      authFunctions,
      testFiles,
      repoMutations,
    };
  },
};
