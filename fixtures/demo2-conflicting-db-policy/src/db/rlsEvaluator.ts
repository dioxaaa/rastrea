import fs from 'node:fs';
import path from 'node:path';
import type { InvoiceRecord, SessionUser } from '../auth/session.ts';

export interface ParsedRlsPolicy {
  name: string;
  table: string;
  command: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'ALL';
  role: string;
  usingExpr: string;
}

export function loadInvoicesRlsPolicies(sqlFilePath?: string): ParsedRlsPolicy[] {
  const target =
    sqlFilePath ??
    path.resolve(import.meta.dirname, '../../db/migrations/002_rls_policies.sql');
  const sql = fs.readFileSync(target, 'utf8');
  const policies: ParsedRlsPolicy[] = [];
  const regex =
    /CREATE\s+POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+([a-zA-Z0-9_]+)\s+FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+TO\s+([a-zA-Z0-9_]+)\s+USING\s*\(([\s\S]*?)\)\s*;/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(sql)) !== null) {
    policies.push({
      name: match[1],
      table: match[2],
      command: match[3].toUpperCase() as ParsedRlsPolicy['command'],
      role: match[4],
      usingExpr: match[5].replace(/\s+/g, ' ').trim(),
    });
  }
  return policies;
}

export function canDatabaseSessionAccessInvoice(
  user: SessionUser,
  invoice: InvoiceRecord,
  operation: 'SELECT' | 'UPDATE',
  sqlFilePath?: string
): boolean {
  const policies = loadInvoicesRlsPolicies(sqlFilePath).filter(
    (p) => p.table === 'invoices' && (p.command === 'ALL' || p.command === operation)
  );

  // PostgreSQL combines permissive policies with logical OR
  return policies.some((policy) => {
    const expr = policy.usingExpr;
    if (expr === 'true') {
      return true;
    }
    const checksOwner = expr.includes("owner_id = current_setting('app.user_id')");
    const checksAdmin = expr.includes("current_setting('app.user_role') = 'billing_admin'");
    const checksOrg = expr.includes("org_id = current_setting('app.org_id')");

    const ownerMatch = checksOwner && invoice.ownerId === user.id;
    const adminMatch = checksAdmin && user.role === 'billing_admin';
    const orgMatch = !checksOrg || invoice.orgId === user.orgId;

    return orgMatch && (ownerMatch || adminMatch);
  });
}
