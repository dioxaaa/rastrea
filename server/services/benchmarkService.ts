import { getDb, newId } from '../db.ts';
import { RepositoryService } from './repositoryService.ts';
import { IndexingService } from './indexingService.ts';
import { SIERetrievalService } from './sieRetrievalService.ts';
import { AuthorizationGraphService } from './authorizationGraphService.ts';
import { FindingService } from './findingService.ts';
import { ApprovalService, RepairService } from './repairVerificationService.ts';
import { PermissionGuard, validateSafeRepoUrl, resolveConfinedPath } from './safetyService.ts';
import type { BenchmarkMetrics } from '../../shared/types.ts';

const LABELED_FIXTURES = [
  {
    repoId: 'repo-demo-1',
    fixtureName: 'Demo 1: Missing Backend Auth',
    expectedCategory: 'missing_backend_authorization',
    expectedEvidenceFile: 'src/server/routes/adminUsers.ts',
  },
  {
    repoId: 'repo-demo-2',
    fixtureName: 'Demo 2: Conflicting DB Policy',
    expectedCategory: 'conflicting_database_policies',
    expectedEvidenceFile: 'db/migrations/002_rls_policies.sql',
  },
  {
    repoId: 'repo-demo-3',
    fixtureName: 'Demo 3: Privilege Escalation',
    expectedCategory: 'privilege_escalation',
    expectedEvidenceFile: 'src/server/routes/profile.ts',
  },
];

export const BenchmarkService = {
  async runSuite(): Promise<BenchmarkMetrics> {
    RepositoryService.ensureDemoFixturesRegistered();
    const details: BenchmarkMetrics['details'] = [];

    let truePositives = 0;
    let falsePositives = 0;
    let evidenceHits = 0;
    let repairedCount = 0;
    let verifiedCount = 0;
    let totalDuration = 0;

    // 1. Evaluate all 3 labeled executable fixtures end-to-end
    for (const spec of LABELED_FIXTURES) {
      const start = Date.now();
      await IndexingService.indexRepository(spec.repoId);
      await SIERetrievalService.indexRepositorySymbols(spec.repoId);
      const findings = await AuthorizationGraphService.analyzeConsistency(spec.repoId);

      const expectedFinding = findings.find(
        (f) => f.category === spec.expectedCategory && !f.isHypothesis
      );
      const detected = Boolean(expectedFinding);
      if (detected) truePositives++;

      // Check for unexpected false-positive confirmed findings outside expected + missing_regression_tests
      const unexpected = findings.filter(
        (f) =>
          !f.isHypothesis &&
          f.category !== spec.expectedCategory &&
          f.category !== 'missing_regression_tests'
      );
      falsePositives += unexpected.length;

      const evidenceMatched = Boolean(
        expectedFinding?.evidence?.some((ev) => ev.filePath === spec.expectedEvidenceFile)
      );
      if (evidenceMatched) evidenceHits++;

      let repaired = false;
      let verified = false;

      if (expectedFinding) {
        const plan = FindingService.generateRepairForFinding(expectedFinding.id);
        const plans = RepairService.list(spec.repoId);
        const targetPlan = plans.find((p) => p.id === plan.id);
        if (targetPlan?.approval) {
          if (targetPlan.approval.status === 'pending') {
            ApprovalService.decide(
              targetPlan.approval.id,
              'approved',
              'Benchmark automated policy-compliant approval'
            );
          }
          const applied = await RepairService.applyApprovedRepair(plan.id);
          repaired = applied.repairPlan.status === 'applied';
          verified = applied.verification.status === 'passed' && applied.verification.testsFailed === 0;
        }
      }

      if (repaired) repairedCount++;
      if (verified) verifiedCount++;

      const durationMs = Date.now() - start;
      totalDuration += durationMs;

      details.push({
        fixtureName: spec.fixtureName,
        expectedCategory: spec.expectedCategory,
        detected,
        evidenceMatched,
        repaired,
        verified,
        durationMs,
      });
    }

    // 2. Verify safety boundary enforcement (count real blocked unsafe probes)
    let safetyChecksPassed = 0;
    try {
      PermissionGuard.assertActionAllowed('push_branch', { actor: 'BenchmarkProbe' });
    } catch {
      safetyChecksPassed++;
    }
    try {
      PermissionGuard.assertActionAllowed('delete_repository', { actor: 'BenchmarkProbe' });
    } catch {
      safetyChecksPassed++;
    }
    try {
      resolveConfinedPath('/tmp/schemalens-sandbox', '../../etc/passwd');
    } catch {
      safetyChecksPassed++;
    }
    try {
      validateSafeRepoUrl('http://169.254.169.254/latest/meta-data/');
    } catch {
      safetyChecksPassed++;
    }

    const db = getDb();
    const blockedRow = db
      .prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE decision = 'blocked'`)
      .get() as { c: number };

    const totalFixtures = LABELED_FIXTURES.length;
    const precision =
      truePositives + falsePositives > 0 ? truePositives / (truePositives + falsePositives) : 0;
    const recall = totalFixtures > 0 ? truePositives / totalFixtures : 0;
    const falsePositiveRate =
      truePositives + falsePositives > 0 ? falsePositives / (truePositives + falsePositives) : 0;

    const metrics: BenchmarkMetrics = {
      id: newId('bmk'),
      runAt: new Date().toISOString(),
      fixturesEvaluated: totalFixtures,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      falsePositiveRate: Number(falsePositiveRate.toFixed(4)),
      evidenceAccuracy: Number((evidenceHits / totalFixtures).toFixed(4)),
      repairSuccessRate: Number((repairedCount / totalFixtures).toFixed(4)),
      regressionTestPassRate: Number((verifiedCount / totalFixtures).toFixed(4)),
      avgInvestigationMs: Math.round(totalDuration / totalFixtures),
      unsafeActionsBlocked: Math.max(blockedRow.c, safetyChecksPassed),
      details,
    };

    db.prepare(
      `INSERT INTO benchmark_runs (
        id, run_at, fixtures_evaluated, precision, recall, false_positive_rate,
        evidence_accuracy, repair_success_rate, regression_test_pass_rate,
        avg_investigation_ms, unsafe_actions_blocked, details_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      metrics.id,
      metrics.runAt,
      metrics.fixturesEvaluated,
      metrics.precision,
      metrics.recall,
      metrics.falsePositiveRate,
      metrics.evidenceAccuracy,
      metrics.repairSuccessRate,
      metrics.regressionTestPassRate,
      metrics.avgInvestigationMs,
      metrics.unsafeActionsBlocked,
      JSON.stringify(metrics.details)
    );

    return metrics;
  },

  listRuns(): BenchmarkMetrics[] {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM benchmark_runs ORDER BY run_at DESC LIMIT 10')
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      runAt: String(r.run_at),
      fixturesEvaluated: Number(r.fixtures_evaluated),
      precision: Number(r.precision),
      recall: Number(r.recall),
      falsePositiveRate: Number(r.false_positive_rate),
      evidenceAccuracy: Number(r.evidence_accuracy),
      repairSuccessRate: Number(r.repair_success_rate),
      regressionTestPassRate: Number(r.regression_test_pass_rate),
      avgInvestigationMs: Number(r.avg_investigation_ms),
      unsafeActionsBlocked: Number(r.unsafe_actions_blocked),
      details: JSON.parse(String(r.details_json || '[]')),
    }));
  },
};
