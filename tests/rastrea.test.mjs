import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getDb } from '../server/db.ts';
import { RepositoryService } from '../server/services/repositoryService.ts';
import { IndexingService } from '../server/services/indexingService.ts';
import { SIERetrievalService, validateSieApiKey } from '../server/services/sieRetrievalService.ts';
import { AuthorizationGraphService } from '../server/services/authorizationGraphService.ts';
import { InvestigationAgent } from '../server/services/investigationAgent.ts';
import { RepairService } from '../server/services/repairVerificationService.ts';
import {
  PermissionGuard,
  BlockedActionError,
  ApprovalRequiredError,
  resolveConfinedPath,
  validateSafeRepoUrl,
  redactSecrets,
} from '../server/services/safetyService.ts';
import { BenchmarkService } from '../server/services/benchmarkService.ts';

test('database initializes all 18+ tables and registers 3 demo fixtures', () => {
  const db = getDb();
  const tables = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
    .all()
    .map((r) => String(r.name));

  for (const expected of [
    'users',
    'organizations',
    'repositories',
    'repository_versions',
    'indexed_files',
    'code_symbols',
    'authorization_entities',
    'authorization_relationships',
    'investigations',
    'investigation_steps',
    'tool_executions',
    'findings',
    'finding_evidence',
    'repair_plans',
    'patches',
    'approvals',
    'verification_runs',
    'audit_logs',
  ]) {
    assert.ok(tables.includes(expected), `Missing table ${expected}`);
  }

  const repos = RepositoryService.ensureDemoFixturesRegistered();
  assert.equal(repos.length, 3);
});

test('safety service blocks prohibited actions, path traversal, SSRF, and redacts secrets', () => {
  assert.throws(() => PermissionGuard.assertActionAllowed('push_branch'), BlockedActionError);
  assert.throws(() => PermissionGuard.assertActionAllowed('delete_repository'), BlockedActionError);
  assert.throws(() => PermissionGuard.assertActionAllowed('apply_patch', {}), ApprovalRequiredError);
  assert.throws(() => resolveConfinedPath('/tmp/base', '../../etc/passwd'), BlockedActionError);
  assert.throws(() => validateSafeRepoUrl('http://169.254.169.254/latest'), BlockedActionError);
  assert.throws(() => validateSafeRepoUrl('https://user:secret@github.com/org/repo.git'), BlockedActionError);
  assert.throws(() => validateSafeRepoUrl('https://metadata.google.internal/computeMetadata/v1/'), BlockedActionError);

  const scrubbed = redactSecrets('const key = "sk-sie-1234567890abcdef"; Bearer eyJhbGciOiJIUzI1NiJ9.payloadTest.sig');
  assert.ok(!scrubbed.includes('1234567890abcdef'));
  assert.ok(!scrubbed.includes('payloadTest'));
});

test('SIE retrieval validates masked or non-ASCII keys cleanly without throwing ByteString errors', async () => {
  const masked = validateSieApiKey('sk-sie-MV9eH\u2026Kja9');
  assert.equal(masked.configured, true);
  assert.equal(masked.valid, false);
  assert.ok(masked.error && masked.error.includes('ellipsis'));

  const placeholder = validateSieApiKey('MY_SIE_API_KEY');
  assert.equal(placeholder.configured, false);
  assert.equal(placeholder.valid, false);

  const validFormat = validateSieApiKey('sk-sie-asciiTestKey123456');
  assert.equal(validFormat.configured, true);
  assert.equal(validFormat.valid, true);

  const prevKey = process.env.SIE_API_KEY;
  process.env.SIE_API_KEY = 'sk-sie-MV9eH\u2026Kja9';
  try {
    const health = await SIERetrievalService.checkHealth(true);
    assert.equal(health.configured, true);
    assert.equal(health.reachable, false);
    assert.equal(health.mode, 'local_fallback');
    assert.ok(health.lastError && !health.lastError.includes('ByteString'));
  } finally {
    if (prevKey === undefined) delete process.env.SIE_API_KEY;
    else process.env.SIE_API_KEY = prevKey;
    await SIERetrievalService.checkHealth(true);
  }
});

test('end-to-end indexing, Superlinked SIE retrieval, investigation, and isolated repair verification benchmark', async () => {
  const repo = await IndexingService.indexRepository('repo-demo-1');
  assert.ok(repo.totalFiles >= 5);
  assert.ok(repo.relevantLines > 50);

  const sieIdx = await SIERetrievalService.indexRepositorySymbols('repo-demo-1');
  assert.ok(sieIdx.indexedCount > 0);

  const search = await SIERetrievalService.semanticSearch('repo-demo-1', 'admin role check middleware', {
    layer: 'backend',
  });
  assert.ok(search.hits.length > 0);
  assert.ok(search.hits.every((h) => h.layer === 'backend'));

  const inv = await InvestigationAgent.startInvestigation('repo-demo-1');
  assert.equal(inv.status, 'awaiting_approval');
  assert.ok(inv.agentModel.startsWith('superlinked-sie-'));

  // Verify applying without approval fails
  const plans = RepairService.list('repo-demo-1');
  assert.ok(plans.length >= 1);
  await assert.rejects(() => RepairService.applyApprovedRepair(plans[0].id), ApprovalRequiredError);

  // Run full 3-fixture benchmark suite
  const metrics = await BenchmarkService.runSuite();
  assert.equal(metrics.fixturesEvaluated, 3);
  assert.equal(metrics.recall, 1);
  assert.equal(metrics.precision, 1);
  assert.equal(metrics.evidenceAccuracy, 1);
  assert.equal(metrics.repairSuccessRate, 1);
  assert.equal(metrics.regressionTestPassRate, 1);
  assert.ok(metrics.unsafeActionsBlocked >= 4);

  // Confirm original demo1 file remains untouched after isolated patching
  const origAdminUsers = fs.readFileSync(
    'fixtures/demo1-missing-backend-auth/src/server/routes/adminUsers.ts',
    'utf8'
  );
  assert.ok(origAdminUsers.includes('VULNERABILITY'));
});
