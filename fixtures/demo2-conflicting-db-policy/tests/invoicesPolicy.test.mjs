import test from 'node:test';
import assert from 'node:assert/strict';
import { handleGetInvoiceById } from '../src/server/routes/invoices.ts';
import { canDatabaseSessionAccessInvoice } from '../src/db/rlsEvaluator.ts';

const alice = { id: 'user-alice', orgId: 'org-alpha', role: 'member' };
const admin = { id: 'user-admin', orgId: 'org-alpha', role: 'billing_admin' };
const bobInvoice = { id: 'inv-202', orgId: 'org-beta', ownerId: 'user-bob', amountCents: 99000, status: 'paid' };

test('backend API denies cross-owner invoice read', () => {
  const res = handleGetInvoiceById(alice, 'inv-202');
  assert.equal(res.status, 403);
});

test('billing_admin can access invoice at database layer', () => {
  const allowed = canDatabaseSessionAccessInvoice(admin, bobInvoice, 'SELECT');
  assert.equal(allowed, true);
});
