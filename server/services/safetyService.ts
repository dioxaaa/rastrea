import path from 'node:path';
import { getDb, newId } from '../db.ts';
import type { AuditLog } from '../../shared/types.ts';

export class BlockedActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockedActionError';
  }
}

export class ApprovalRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApprovalRequiredError';
  }
}

const SECRET_PATTERNS: RegExp[] = [
  /sk-sie-[A-Za-z0-9_-]{8,}/g,
  /sk-[A-Za-z0-9_-]{16,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /xox[baprs]-[0-9A-Za-z-]{10,}/g,
  /\bBearer\s+(?:sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+)/g,
  /-----BEGIN [A-Z ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+ PRIVATE KEY-----/g,
  /(password|secret|api_key|apikey|token)\s*[:=]\s*["']([^"'\n]{8,})["']/gi,
];

export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, (match, keyName?: string) => {
      if (keyName) {
        return `${keyName}: "[REDACTED_SECRET]"`;
      }
      if (match.toLowerCase().startsWith('bearer ')) {
        return 'Bearer [REDACTED_SECRET]';
      }
      return '[REDACTED_SECRET]';
    });
  }
  return output;
}

export function resolveConfinedPath(baseDir: string, relOrTargetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relOrTargetPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    AuditService.log({
      repositoryId: null,
      actor: 'PermissionGuard',
      actionType: 'path_traversal_attempt',
      resourceType: 'filesystem',
      resourceId: relOrTargetPath,
      decision: 'blocked',
      details: `Blocked path traversal outside confined base directory: ${relOrTargetPath}`,
    });
    throw new BlockedActionError(`Path escapes confined repository boundary: ${relOrTargetPath}`);
  }
  return resolvedTarget;
}

export function validateSafeRepoUrl(rawUrl: string): URL {
  const cleaned = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new BlockedActionError('Invalid repository URL syntax.');
  }
  if (parsed.protocol !== 'https:') {
    throw new BlockedActionError('Only HTTPS Git repository URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new BlockedActionError('Repository URLs with embedded credentials are not permitted.');
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const blockedHosts = [
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '::1',
    '169.254.169.254',
    'metadata.google.internal',
    'metadata.goog',
  ];
  if (
    blockedHosts.includes(host) ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.localdomain')
  ) {
    AuditService.log({
      repositoryId: null,
      actor: 'PermissionGuard',
      actionType: 'ssrf_blocked_url',
      resourceType: 'git_url',
      resourceId: cleaned,
      decision: 'blocked',
      details: `Blocked private/loopback/metadata host in repository URL: ${host}`,
    });
    throw new BlockedActionError(`Blocked private or loopback host: ${host}`);
  }
  return parsed;
}

const ALWAYS_BLOCKED_ACTIONS = new Set([
  'delete_repository',
  'push_branch',
  'deploy_changes',
  'arbitrary_shell',
  'modify_production',
  'expose_secrets',
]);

const APPROVAL_REQUIRED_ACTIONS = new Set([
  'apply_patch',
  'write_test',
  'install_dependencies',
  'run_repository_tests',
  'run_build',
  'modify_db_migrations',
]);

export const PermissionGuard = {
  assertActionAllowed(
    action: string,
    opts: {
      repositoryId?: string | null;
      repairPlanId?: string;
      actor?: string;
      resourceId?: string;
    } = {}
  ): void {
    const actor = opts.actor || 'InvestigationAgent';
    const repositoryId = opts.repositoryId ?? null;
    const resourceId = opts.resourceId || opts.repairPlanId || action;

    if (ALWAYS_BLOCKED_ACTIONS.has(action)) {
      AuditService.log({
        repositoryId,
        actor,
        actionType: action,
        resourceType: 'safety_boundary',
        resourceId,
        decision: 'blocked',
        details: `Action "${action}" is permanently blocked by RASTREA safety policy.`,
      });
      throw new BlockedActionError(
        `Safety policy blocks action "${action}". Repository deletion, branch pushes, deployments, and arbitrary shell execution are never allowed.`
      );
    }

    if (APPROVAL_REQUIRED_ACTIONS.has(action)) {
      if (!opts.repairPlanId) {
        AuditService.log({
          repositoryId,
          actor,
          actionType: action,
          resourceType: 'repair_plan',
          resourceId,
          decision: 'blocked',
          details: `Action "${action}" attempted without an approved repair plan ID.`,
        });
        throw new ApprovalRequiredError(
          `Explicit human approval is required before executing "${action}".`
        );
      }

      const db = getDb();
      const approval = db
        .prepare(
          `SELECT id, status FROM approvals WHERE repair_plan_id = ? ORDER BY requested_at DESC LIMIT 1`
        )
        .get(opts.repairPlanId) as { id: string; status: string } | undefined;

      if (!approval || approval.status !== 'approved') {
        AuditService.log({
          repositoryId,
          actor,
          actionType: action,
          resourceType: 'repair_plan',
          resourceId: opts.repairPlanId,
          decision: 'blocked',
          details: `Action "${action}" blocked because human approval status is "${approval?.status ?? 'missing'}".`,
        });
        throw new ApprovalRequiredError(
          `Action "${action}" requires explicit human approval (current status: ${approval?.status ?? 'not requested'}).`
        );
      }
    }
  },
};

export const AuditService = {
  log(entry: {
    repositoryId: string | null;
    actor: string;
    actionType: string;
    resourceType: string;
    resourceId: string;
    decision: 'allowed' | 'approved' | 'rejected' | 'blocked';
    details: string;
  }): AuditLog {
    const db = getDb();
    const record: AuditLog = {
      id: newId('aud'),
      repositoryId: entry.repositoryId,
      actor: entry.actor,
      actionType: entry.actionType,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      decision: entry.decision,
      details: redactSecrets(entry.details),
      createdAt: new Date().toISOString(),
    };

    db.prepare(
      `INSERT INTO audit_logs (id, repository_id, actor, action_type, resource_type, resource_id, decision, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.repositoryId,
      record.actor,
      record.actionType,
      record.resourceType,
      record.resourceId,
      record.decision,
      record.details,
      record.createdAt
    );

    return record;
  },

  list(limit = 100, repositoryId?: string): AuditLog[] {
    const safeLimit = Math.max(1, Math.min(500, Number.isFinite(limit) ? Math.trunc(limit) : 100));
    const db = getDb();
    const rows = repositoryId
      ? (db
          .prepare(
            `SELECT * FROM audit_logs WHERE repository_id = ? ORDER BY created_at DESC LIMIT ?`
          )
          .all(repositoryId, safeLimit) as Array<Record<string, unknown>>)
      : (db
          .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`)
          .all(safeLimit) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      repositoryId: r.repository_id ? String(r.repository_id) : null,
      actor: String(r.actor),
      actionType: String(r.action_type),
      resourceType: String(r.resource_type),
      resourceId: String(r.resource_id),
      decision: r.decision as AuditLog['decision'],
      details: String(r.details),
      createdAt: String(r.created_at),
    }));
  },
};
