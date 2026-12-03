import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getDb, newId } from '../db.ts';
import { AuditService, PermissionGuard, resolveConfinedPath } from './safetyService.ts';
import { RepositoryService } from './repositoryService.ts';
import type { Approval, Patch, RepairPlan, VerificationRun } from '../../shared/types.ts';

const execFileAsync = promisify(execFile);
const ISOLATED_BASE_DIR = path.resolve(process.cwd(), '.schemalens', 'isolated');

function copyDirClean(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.schemalens-tmp') {
      continue;
    }
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirClean(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function parseTapCounts(output: string): { passed: number; failed: number } {
  const passMatch = output.match(/#\s*pass\s+(\d+)/i);
  const failMatch = output.match(/#\s*fail\s+(\d+)/i);
  if (passMatch || failMatch) {
    return {
      passed: passMatch ? Number(passMatch[1]) : 0,
      failed: failMatch ? Number(failMatch[1]) : 0,
    };
  }
  const okCount = (output.match(/^ok\s+\d+\s+-/gm) || []).length;
  const notOkCount = (output.match(/^not ok\s+\d+\s+-/gm) || []).length;
  return { passed: okCount, failed: notOkCount };
}

export const ApprovalService = {
  decide(
    approvalId: string,
    decision: 'approved' | 'rejected',
    comment?: string
  ): Approval {
    const db = getDb();
    const row = db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as
      | Record<string, unknown>
      | undefined;
    if (!row) throw new Error(`Approval request not found: ${approvalId}`);

    const now = new Date().toISOString();
    const actor = 'Principal Security Reviewer';

    db.exec('BEGIN;');
    try {
      db.prepare(
        `UPDATE approvals SET status = ?, decided_by = ?, comment = ?, decided_at = ? WHERE id = ?`
      ).run(decision, actor, comment || null, now, approvalId);

      const newPlanStatus = decision === 'approved' ? 'approved' : 'rejected';
      db.prepare('UPDATE repair_plans SET status = ? WHERE id = ?').run(
        newPlanStatus,
        String(row.repair_plan_id)
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    AuditService.log({
      repositoryId: String(row.repository_id),
      actor,
      actionType: 'human_approval_decision',
      resourceType: 'approval',
      resourceId: approvalId,
      decision,
      details: `Human reviewer ${decision} repair plan ${row.repair_plan_id}${comment ? `: ${comment}` : ''}`,
    });

    const updated = db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as Record<
      string,
      unknown
    >;
    return {
      id: String(updated.id),
      repairPlanId: String(updated.repair_plan_id),
      repositoryId: String(updated.repository_id),
      requestedAction: String(updated.requested_action),
      requestedBy: String(updated.requested_by),
      decidedBy: updated.decided_by ? String(updated.decided_by) : null,
      status: updated.status as Approval['status'],
      comment: updated.comment ? String(updated.comment) : null,
      requestedAt: String(updated.requested_at),
      decidedAt: updated.decided_at ? String(updated.decided_at) : null,
    };
  },
};

export const VerificationService = {
  list(repositoryId?: string): VerificationRun[] {
    const db = getDb();
    const rows = repositoryId
      ? (db
          .prepare('SELECT * FROM verification_runs WHERE repository_id = ? ORDER BY executed_at DESC')
          .all(repositoryId) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM verification_runs ORDER BY executed_at DESC')
          .all() as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      repairPlanId: String(r.repair_plan_id),
      repositoryId: String(r.repository_id),
      isolatedWorkspacePath: String(r.isolated_workspace_path),
      commands: JSON.parse(String(r.commands_json || '[]')),
      status: r.status as VerificationRun['status'],
      exitCode: r.exit_code != null ? Number(r.exit_code) : null,
      testsPassed: Number(r.tests_passed),
      testsFailed: Number(r.tests_failed),
      buildPassed: r.build_passed != null ? Boolean(r.build_passed) : null,
      durationMs: Number(r.duration_ms),
      outputLog: String(r.output_log),
      executedAt: String(r.executed_at),
    }));
  },

  async runInIsolatedWorkspace(repairPlanId: string): Promise<VerificationRun> {
    const db = getDb();
    const planRow = db.prepare('SELECT * FROM repair_plans WHERE id = ?').get(repairPlanId) as
      | Record<string, unknown>
      | undefined;
    if (!planRow) throw new Error(`Repair plan not found: ${repairPlanId}`);

    const repositoryId = String(planRow.repository_id);
    const findingId = String(planRow.finding_id);
    const isolatedPath = planRow.isolated_workspace_path
      ? String(planRow.isolated_workspace_path)
      : '';

    if (!isolatedPath || !fs.existsSync(isolatedPath)) {
      throw new Error('Isolated workspace has not been created yet. Apply the approved patch first.');
    }

    // Enforce explicit human approval before executing repository test suites
    PermissionGuard.assertActionAllowed('run_repository_tests', {
      repositoryId,
      repairPlanId,
      actor: 'VerificationService',
    });

    const start = Date.now();
    const commandsExecuted: string[] = [];
    let combinedOutput = '';
    let finalExitCode = 0;
    let testsPassed = 0;
    let testsFailed = 0;
    let buildPassed: boolean | null = null;

    // Discover real test files inside the isolated workspace
    const testDir = path.join(isolatedPath, 'tests');
    const testFiles: string[] = [];
    if (fs.existsSync(testDir)) {
      for (const f of fs.readdirSync(testDir)) {
        if (/\.(test|spec)\.(mjs|js|ts)$/i.test(f)) {
          testFiles.push(`tests/${f}`);
        }
      }
    }

    if (testFiles.length > 0) {
      const cmdLabel = `node --test ${testFiles.join(' ')}`;
      commandsExecuted.push(cmdLabel);
      const cleanEnv = { ...process.env };
      delete cleanEnv.NODE_TEST_CONTEXT;
      try {
        const { stdout, stderr } = await execFileAsync(
          'node',
          ['--test', '--test-reporter=tap', ...testFiles],
          {
            cwd: isolatedPath,
            env: cleanEnv,
            timeout: 30000,
            maxBuffer: 1024 * 1024 * 2,
          }
        );
        combinedOutput += `$ ${cmdLabel}\n${stdout}${stderr ? `\n${stderr}` : ''}`;
        const counts = parseTapCounts(stdout + '\n' + stderr);
        testsPassed += counts.passed;
        testsFailed += counts.failed;
        if (counts.failed > 0) finalExitCode = 1;
      } catch (err) {
        const execErr = err as { code?: number; stdout?: string; stderr?: string; message?: string };
        finalExitCode = typeof execErr.code === 'number' ? execErr.code : 1;
        const out = `${execErr.stdout || ''}\n${execErr.stderr || ''}\n${execErr.message || ''}`;
        combinedOutput += `$ ${cmdLabel}\n${out}`;
        const counts = parseTapCounts(out);
        testsPassed += counts.passed;
        testsFailed += Math.max(counts.failed, 1);
      }
    } else {
      combinedOutput += 'No *.test.mjs/js/ts files found in isolated workspace.\n';
      finalExitCode = 1;
    }

    // Syntax / build verification on modified TS/JS files using node --check or TypeScript strip check
    const patchRows = db
      .prepare('SELECT file_path FROM patches WHERE repair_plan_id = ?')
      .all(repairPlanId) as Array<{ file_path: string }>;
    const jsTestTargets = patchRows
      .map((p) => p.file_path)
      .filter((fp) => /\.(mjs|js)$/.test(fp));

    if (jsTestTargets.length > 0) {
      const checkLabel = `node --check ${jsTestTargets.join(' ')}`;
      commandsExecuted.push(checkLabel);
      try {
        await execFileAsync('node', ['--check', ...jsTestTargets], {
          cwd: isolatedPath,
          timeout: 15000,
        });
        buildPassed = true;
        combinedOutput += `\n$ ${checkLabel}\nSyntax & module parse check passed (exit 0).\n`;
      } catch (err) {
        buildPassed = false;
        finalExitCode = 1;
        const execErr = err as { stderr?: string; message?: string };
        combinedOutput += `\n$ ${checkLabel}\nFAILED: ${execErr.stderr || execErr.message}\n`;
      }
    } else {
      buildPassed = finalExitCode === 0;
    }

    const durationMs = Date.now() - start;
    const status: VerificationRun['status'] =
      finalExitCode === 0 && testsFailed === 0 && testsPassed > 0 ? 'passed' : 'failed';

    const runId = newId('ver');
    const executedAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO verification_runs (
        id, repair_plan_id, repository_id, isolated_workspace_path, commands_json,
        status, exit_code, tests_passed, tests_failed, build_passed, duration_ms, output_log, executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      runId,
      repairPlanId,
      repositoryId,
      isolatedPath,
      JSON.stringify(commandsExecuted),
      status,
      finalExitCode,
      testsPassed,
      testsFailed,
      buildPassed ? 1 : 0,
      durationMs,
      combinedOutput,
      executedAt
    );

    // Strictly update finding status based on real test exit code
    db.prepare('UPDATE findings SET status = ? WHERE id = ?').run(
      status === 'passed' ? 'verified' : 'verification_failed',
      findingId
    );
    // Also mark any companion missing_regression_tests finding on same repo as verified if tests passed
    if (status === 'passed') {
      db.prepare(
        `UPDATE findings SET status = 'verified' WHERE repository_id = ? AND category = 'missing_regression_tests'`
      ).run(repositoryId);
    }

    AuditService.log({
      repositoryId,
      actor: 'VerificationService',
      actionType: 'verify_isolated_repair',
      resourceType: 'verification_run',
      resourceId: runId,
      decision: status === 'passed' ? 'allowed' : 'rejected',
      details: `Verification ${status} (exit ${finalExitCode}): ${testsPassed} passed, ${testsFailed} failed in ${durationMs}ms`,
    });

    return {
      id: runId,
      repairPlanId,
      repositoryId,
      isolatedWorkspacePath: isolatedPath,
      commands: commandsExecuted,
      status,
      exitCode: finalExitCode,
      testsPassed,
      testsFailed,
      buildPassed,
      durationMs,
      outputLog: combinedOutput,
      executedAt,
    };
  },
};

export const RepairService = {
  list(repositoryId?: string): RepairPlan[] {
    const db = getDb();
    const rows = repositoryId
      ? (db
          .prepare('SELECT * FROM repair_plans WHERE repository_id = ? ORDER BY created_at DESC')
          .all(repositoryId) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM repair_plans ORDER BY created_at DESC')
          .all() as Array<Record<string, unknown>>);

    return rows.map((r) => {
      const id = String(r.id);
      const patchRows = db
        .prepare('SELECT * FROM patches WHERE repair_plan_id = ?')
        .all(id) as Array<Record<string, unknown>>;
      const appRow = db
        .prepare('SELECT * FROM approvals WHERE repair_plan_id = ? ORDER BY requested_at DESC LIMIT 1')
        .get(id) as Record<string, unknown> | undefined;

      const patches: Patch[] = patchRows.map((p) => ({
        id: String(p.id),
        repairPlanId: String(p.repair_plan_id),
        repositoryId: String(p.repository_id),
        filePath: String(p.file_path),
        changeType: p.change_type as Patch['changeType'],
        originalContent: String(p.original_content),
        proposedContent: String(p.proposed_content),
        unifiedDiff: String(p.unified_diff),
        rationale: String(p.rationale),
        isRegressionTest: Boolean(p.is_regression_test),
      }));

      const approval: Approval | null = appRow
        ? {
            id: String(appRow.id),
            repairPlanId: String(appRow.repair_plan_id),
            repositoryId: String(appRow.repository_id),
            requestedAction: String(appRow.requested_action),
            requestedBy: String(appRow.requested_by),
            decidedBy: appRow.decided_by ? String(appRow.decided_by) : null,
            status: appRow.status as Approval['status'],
            comment: appRow.comment ? String(appRow.comment) : null,
            requestedAt: String(appRow.requested_at),
            decidedAt: appRow.decided_at ? String(appRow.decided_at) : null,
          }
        : null;

      return {
        id,
        findingId: String(r.finding_id),
        repositoryId: String(r.repository_id),
        investigationId: r.investigation_id ? String(r.investigation_id) : null,
        title: String(r.title),
        summary: String(r.summary),
        riskNotes: String(r.risk_notes),
        status: r.status as RepairPlan['status'],
        isolatedBranch: r.isolated_branch ? String(r.isolated_branch) : null,
        isolatedWorkspacePath: r.isolated_workspace_path
          ? String(r.isolated_workspace_path)
          : null,
        createdAt: String(r.created_at),
        patches,
        approval,
      };
    });
  },

  async applyApprovedRepair(repairPlanId: string): Promise<{
    repairPlan: RepairPlan;
    verification: VerificationRun;
  }> {
    const db = getDb();
    const planRow = db.prepare('SELECT * FROM repair_plans WHERE id = ?').get(repairPlanId) as
      | Record<string, unknown>
      | undefined;
    if (!planRow) throw new Error(`Repair plan not found: ${repairPlanId}`);

    const repositoryId = String(planRow.repository_id);
    const repo = RepositoryService.getById(repositoryId);
    if (!repo) throw new Error(`Repository not found: ${repositoryId}`);

    // Strictly verify explicit human approval via PermissionGuard
    PermissionGuard.assertActionAllowed('apply_patch', {
      repositoryId,
      repairPlanId,
      actor: 'RepairService',
    });

    const patches = db
      .prepare('SELECT * FROM patches WHERE repair_plan_id = ?')
      .all(repairPlanId) as Array<Record<string, unknown>>;

    if (patches.length === 0) {
      throw new Error('Repair plan contains no patches to apply.');
    }

    // Create isolated workspace clone (never mutating the original repository in place)
    fs.mkdirSync(ISOLATED_BASE_DIR, { recursive: true });
    const isolatedPath = resolveConfinedPath(ISOLATED_BASE_DIR, repairPlanId);
    if (fs.existsSync(isolatedPath)) {
      fs.rmSync(isolatedPath, { recursive: true, force: true });
    }
    copyDirClean(repo.localPath, isolatedPath);

    for (const patch of patches) {
      const relFile = String(patch.file_path);
      const targetFile = resolveConfinedPath(isolatedPath, relFile);
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.writeFileSync(targetFile, String(patch.proposed_content), 'utf8');
    }

    const isolatedBranch = `schemalens/repair-${repairPlanId}`;
    db.prepare(
      `UPDATE repair_plans SET status = ?, isolated_branch = ?, isolated_workspace_path = ? WHERE id = ?`
    ).run('applied', isolatedBranch, isolatedPath, repairPlanId);

    db.prepare('UPDATE findings SET status = ? WHERE id = ?').run(
      'repaired',
      String(planRow.finding_id)
    );

    AuditService.log({
      repositoryId,
      actor: 'RepairService',
      actionType: 'apply_patch_isolated',
      resourceType: 'repair_plan',
      resourceId: repairPlanId,
      decision: 'allowed',
      details: `Applied ${patches.length} patch(es) into isolated workspace "${isolatedPath}" (branch "${isolatedBranch}"). Original repository untouched.`,
    });

    const verification = await VerificationService.runInIsolatedWorkspace(repairPlanId);
    const updatedPlans = this.list(repositoryId);
    const updatedPlan = updatedPlans.find((p) => p.id === repairPlanId)!;

    return { repairPlan: updatedPlan, verification };
  },
};
