import { getDb, newId } from '../db.ts';
import { createTwoFilesPatch } from 'diff';
import { RepairGenerationHelper } from './investigationAgent.ts';
import { AuditService } from './safetyService.ts';
import type { Finding, FindingEvidence, RepairPlan } from '../../shared/types.ts';

function mapFindingRow(r: Record<string, unknown>, evidence?: FindingEvidence[]): Finding {
  return {
    id: String(r.id),
    repositoryId: String(r.repository_id),
    investigationId: r.investigation_id ? String(r.investigation_id) : null,
    ruleId: String(r.rule_id),
    category: r.category as Finding['category'],
    title: String(r.title),
    severity: r.severity as Finding['severity'],
    status: r.status as Finding['status'],
    affectedComponents: JSON.parse(String(r.affected_components_json || '[]')),
    rootCause: String(r.root_cause),
    explanation: String(r.explanation),
    confidence: Number(r.confidence),
    potentialImpact: String(r.potential_impact),
    recommendedRemediation: String(r.recommended_remediation),
    verificationProcedure: String(r.verification_procedure),
    isHypothesis: Boolean(r.is_hypothesis),
    createdAt: String(r.created_at),
    evidence,
  };
}

export const FindingService = {
  list(filters: { repositoryId?: string; severity?: string; status?: string } = {}): Finding[] {
    const db = getDb();
    let sql = 'SELECT * FROM findings WHERE 1=1';
    const params: string[] = [];
    if (filters.repositoryId) {
      sql += ' AND repository_id = ?';
      params.push(filters.repositoryId);
    }
    if (filters.severity) {
      sql += ' AND severity = ?';
      params.push(filters.severity);
    }
    if (filters.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }
    sql += ' ORDER BY created_at DESC';

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const evRows = db
        .prepare('SELECT * FROM finding_evidence WHERE finding_id = ?')
        .all(String(r.id)) as Array<Record<string, unknown>>;
      const evidence: FindingEvidence[] = evRows.map((e) => ({
        id: String(e.id),
        findingId: String(e.finding_id),
        filePath: String(e.file_path),
        symbolName: String(e.symbol_name),
        layer: e.layer as FindingEvidence['layer'],
        startLine: Number(e.start_line),
        endLine: Number(e.end_line),
        snippet: String(e.snippet),
        retrievalSource: e.retrieval_source as FindingEvidence['retrievalSource'],
        confidence: Number(e.confidence),
        explanation: String(e.explanation),
      }));
      return mapFindingRow(r, evidence);
    });
  },

  getById(id: string): Finding | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM findings WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const evRows = db
      .prepare('SELECT * FROM finding_evidence WHERE finding_id = ?')
      .all(id) as Array<Record<string, unknown>>;
    const evidence: FindingEvidence[] = evRows.map((e) => ({
      id: String(e.id),
      findingId: String(e.finding_id),
      filePath: String(e.file_path),
      symbolName: String(e.symbol_name),
      layer: e.layer as FindingEvidence['layer'],
      startLine: Number(e.start_line),
      endLine: Number(e.end_line),
      snippet: String(e.snippet),
      retrievalSource: e.retrieval_source as FindingEvidence['retrievalSource'],
      confidence: Number(e.confidence),
      explanation: String(e.explanation),
    }));
    return mapFindingRow(row, evidence);
  },

  generateRepairForFinding(findingId: string): RepairPlan {
    const finding = this.getById(findingId);
    if (!finding) throw new Error(`Finding not found: ${findingId}`);

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM repair_plans WHERE finding_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(findingId) as { id: string } | undefined;

    if (existing) {
      const existingPlan = db
        .prepare('SELECT * FROM repair_plans WHERE id = ?')
        .get(existing.id) as Record<string, unknown>;
      if (existingPlan && existingPlan.status !== 'rejected') {
        return {
          id: String(existingPlan.id),
          findingId: String(existingPlan.finding_id),
          repositoryId: String(existingPlan.repository_id),
          investigationId: existingPlan.investigation_id ? String(existingPlan.investigation_id) : null,
          title: String(existingPlan.title),
          summary: String(existingPlan.summary),
          riskNotes: String(existingPlan.risk_notes),
          status: existingPlan.status as RepairPlan['status'],
          isolatedBranch: existingPlan.isolated_branch ? String(existingPlan.isolated_branch) : null,
          isolatedWorkspacePath: existingPlan.isolated_workspace_path
            ? String(existingPlan.isolated_workspace_path)
            : null,
          createdAt: String(existingPlan.created_at),
        };
      }
    }

    const spec = RepairGenerationHelper.buildRepairForFinding(finding);
    const planId = newId('rep');
    const now = new Date().toISOString();

    db.exec('BEGIN;');
    try {
      db.prepare(
        `INSERT INTO repair_plans (id, finding_id, repository_id, investigation_id, title, summary, risk_notes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        planId,
        finding.id,
        finding.repositoryId,
        finding.investigationId,
        spec.title,
        spec.summary,
        spec.riskNotes,
        'awaiting_approval',
        now
      );

      const insPatch = db.prepare(
        `INSERT INTO patches (id, repair_plan_id, repository_id, file_path, change_type, original_content, proposed_content, unified_diff, rationale, is_regression_test)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of spec.patches) {
        const diffText = createTwoFilesPatch(
          `a/${item.filePath}`,
          `b/${item.filePath}`,
          item.originalContent,
          item.proposedContent
        );
        insPatch.run(
          newId('pat'),
          planId,
          finding.repositoryId,
          item.filePath,
          item.changeType,
          item.originalContent,
          item.proposedContent,
          diffText,
          item.rationale,
          item.isRegressionTest ? 1 : 0
        );
      }

      db.prepare(
        `INSERT INTO approvals (id, repair_plan_id, repository_id, requested_action, requested_by, status, requested_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId('apr'),
        planId,
        finding.repositoryId,
        'Apply code repair & regression tests in isolated workspace and run verification suite',
        'FindingService',
        'pending',
        now
      );

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    AuditService.log({
      repositoryId: finding.repositoryId,
      actor: 'FindingService',
      actionType: 'propose_repair_plan',
      resourceType: 'repair_plan',
      resourceId: planId,
      decision: 'allowed',
      details: `Proposed repair plan "${spec.title}" with ${spec.patches.length} patch(es); awaiting human approval`,
    });

    return {
      id: planId,
      findingId: finding.id,
      repositoryId: finding.repositoryId,
      investigationId: finding.investigationId,
      title: spec.title,
      summary: spec.summary,
      riskNotes: spec.riskNotes,
      status: 'awaiting_approval',
      isolatedBranch: null,
      isolatedWorkspacePath: null,
      createdAt: now,
    };
  },
};
