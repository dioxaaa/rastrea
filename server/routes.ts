import { Router, type Request, type Response } from 'express';
import { getDb } from './db.ts';
import { RepositoryService } from './services/repositoryService.ts';
import { IndexingService } from './services/indexingService.ts';
import { SIERetrievalService } from './services/sieRetrievalService.ts';
import { AuthorizationGraphService } from './services/authorizationGraphService.ts';
import { InvestigationAgent, subscribeInvestigationStream, AGENT_TOOL_NAMES } from './services/investigationAgent.ts';
import { FindingService } from './services/findingService.ts';
import { ApprovalService, RepairService, VerificationService } from './services/repairVerificationService.ts';
import { AuditService, ApprovalRequiredError, BlockedActionError, PermissionGuard, redactSecrets } from './services/safetyService.ts';
import { BenchmarkService } from './services/benchmarkService.ts';
import type { AuthLayer, OverviewStats } from '../shared/types.ts';

function handleError(res: Response, err: unknown): void {
  if (err instanceof BlockedActionError) {
    res.status(403).json({ error: redactSecrets(err.message), code: 'BLOCKED_SAFETY_POLICY' });
    return;
  }
  if (err instanceof ApprovalRequiredError) {
    res.status(409).json({ error: redactSecrets(err.message), code: 'HUMAN_APPROVAL_REQUIRED' });
    return;
  }
  const msg = redactSecrets(err instanceof Error ? err.message : String(err));
  res.status(400).json({ error: msg });
}

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', async (_req: Request, res: Response) => {
    const sie = await SIERetrievalService.checkHealth();
    res.json({
      status: 'ok',
      superlinkedConfigured: sie.configured,
      sieEngine: `Superlinked SIE (${sie.encodeModel} + ${sie.scoreModel})`,
      sie,
      agentToolsCount: AGENT_TOOL_NAMES.length,
    });
  });

  router.post('/sie/check', async (_req: Request, res: Response) => {
    let sie = await SIERetrievalService.checkHealth(true);
    if (sie.mode === 'live_sie' && (sie.vectorStats?.fallbackVectors ?? 0) > 0) {
      await SIERetrievalService.syncAllRepositoriesToLiveSie(false);
      sie = await SIERetrievalService.checkHealth(true);
    }
    res.json(sie);
  });

  router.post('/sie/sync-all', async (_req: Request, res: Response) => {
    try {
      const syncResult = await SIERetrievalService.syncAllRepositoriesToLiveSie(true);
      const sie = await SIERetrievalService.checkHealth(true);
      res.json({ ...syncResult, sie });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/overview', async (_req: Request, res: Response) => {
    const db = getDb();
    const repoStats = db
      .prepare('SELECT COUNT(*) as count, COALESCE(SUM(relevant_lines), 0) as lines FROM repositories')
      .get() as { count: number; lines: number };
    const activeInv = db
      .prepare(`SELECT COUNT(*) as c FROM investigations WHERE status IN ('running', 'queued', 'awaiting_approval')`)
      .get() as { c: number };
    const confirmedF = db
      .prepare(`SELECT COUNT(*) as c FROM findings WHERE is_hypothesis = 0`)
      .get() as { c: number };
    const hypotheses = db
      .prepare(`SELECT COUNT(*) as c FROM findings WHERE is_hypothesis = 1`)
      .get() as { c: number };
    const approvedRepairs = db
      .prepare(`SELECT COUNT(*) as c FROM approvals WHERE status = 'approved'`)
      .get() as { c: number };
    const verRuns = db
      .prepare(`SELECT COUNT(*) as total, SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END) as passed FROM verification_runs`)
      .get() as { total: number; passed: number | null };
    const blockedCount = db
      .prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE decision = 'blocked'`)
      .get() as { c: number };

    const stats: OverviewStats = {
      connectedRepositories: repoStats.count,
      indexedSourceLines: repoStats.lines,
      activeInvestigations: activeInv.c,
      confirmedFindings: confirmedF.c,
      unverifiedHypotheses: hypotheses.c,
      approvedRepairs: approvedRepairs.c,
      successfulVerificationRate:
        verRuns.total > 0 ? Number((((verRuns.passed || 0) / verRuns.total) * 100).toFixed(1)) : 0,
      unsafeActionsBlocked: blockedCount.c,
    };

    const sie = await SIERetrievalService.checkHealth();
    const recentLogs = AuditService.list(12);
    const benchmarks = BenchmarkService.listRuns();

    res.json({
      stats,
      sie,
      superlinkedConfigured: sie.configured,
      sieEngine: `Superlinked SIE (${sie.encodeModel})`,
      recentLogs,
      latestBenchmark: benchmarks[0] || null,
    });
  });

  // Repositories
  router.get('/repositories', (_req: Request, res: Response) => {
    res.json(RepositoryService.list());
  });

  router.post('/repositories/git', async (req: Request, res: Response) => {
    try {
      const { url, name } = req.body as { url?: string; name?: string };
      if (!url || typeof url !== 'string') {
        res.status(400).json({ error: 'Git repository HTTPS URL is required.' });
        return;
      }
      const repo = await RepositoryService.connectGitRepository(url, name);
      await IndexingService.indexRepository(repo.id);
      await SIERetrievalService.indexRepositorySymbols(repo.id);
      AuthorizationGraphService.buildGraph(repo.id);
      res.status(201).json(RepositoryService.getById(repo.id));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/repositories/upload', async (req: Request, res: Response) => {
    try {
      const { fileName, base64Zip } = req.body as { fileName?: string; base64Zip?: string };
      if (!base64Zip || typeof base64Zip !== 'string') {
        res.status(400).json({ error: 'ZIP archive base64 payload is required.' });
        return;
      }
      const buffer = Buffer.from(base64Zip, 'base64');
      if (buffer.length > 25 * 1024 * 1024) {
        res.status(400).json({ error: 'ZIP upload exceeds 25MB limit.' });
        return;
      }
      const repo = RepositoryService.uploadZipRepository(buffer, fileName || 'uploaded-repo');
      await IndexingService.indexRepository(repo.id);
      await SIERetrievalService.indexRepositorySymbols(repo.id);
      AuthorizationGraphService.buildGraph(repo.id);
      res.status(201).json(RepositoryService.getById(repo.id));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/repositories/:id', (req: Request, res: Response) => {
    const details = RepositoryService.getDetails(String(req.params.id));
    if (!details) {
      res.status(404).json({ error: 'Repository not found' });
      return;
    }
    res.json(details);
  });

  router.post('/repositories/:id/index', async (req: Request, res: Response) => {
    try {
      const repoId = String(req.params.id);
      const repo = await IndexingService.indexRepository(repoId);
      const sie = await SIERetrievalService.indexRepositorySymbols(repoId);
      const graph = AuthorizationGraphService.buildGraph(repoId);
      res.json({
        repository: RepositoryService.getById(repoId) || repo,
        sie,
        graphSummary: {
          entities: graph.entities.length,
          relationships: graph.relationships.length,
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/repositories/:id/search', async (req: Request, res: Response) => {
    try {
      const repoId = String(req.params.id);
      const { query, layer, language, limit } = req.body as {
        query?: string;
        layer?: AuthLayer;
        language?: string;
        limit?: number;
      };
      if (!query || typeof query !== 'string') {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const result = await SIERetrievalService.semanticSearch(repoId, query, {
        layer,
        language,
        limit,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Authorization Graph
  router.get('/repositories/:id/graph', (req: Request, res: Response) => {
    const repoId = String(req.params.id);
    const graph = AuthorizationGraphService.getGraph(repoId);
    res.json(graph);
  });

  router.post('/repositories/:id/graph/build', (req: Request, res: Response) => {
    try {
      const repoId = String(req.params.id);
      const graph = AuthorizationGraphService.buildGraph(repoId);
      res.json(graph);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Investigations
  router.get('/investigations', (req: Request, res: Response) => {
    const repositoryId = typeof req.query.repositoryId === 'string' ? req.query.repositoryId : undefined;
    res.json(InvestigationAgent.list(repositoryId));
  });

  router.post('/investigations', async (req: Request, res: Response) => {
    try {
      const { repositoryId, objective } = req.body as { repositoryId?: string; objective?: string };
      if (!repositoryId) {
        res.status(400).json({ error: 'repositoryId is required' });
        return;
      }
      // Ensure indexed first
      const repo = RepositoryService.getById(repositoryId);
      if (!repo) {
        res.status(404).json({ error: 'Repository not found' });
        return;
      }
      if (repo.indexingStatus !== 'indexed') {
        await IndexingService.indexRepository(repositoryId);
        await SIERetrievalService.indexRepositorySymbols(repositoryId);
      }
      const inv = await InvestigationAgent.startInvestigation(repositoryId, objective);
      res.status(201).json(InvestigationAgent.getDetails(inv.id));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/investigations/:id', (req: Request, res: Response) => {
    const details = InvestigationAgent.getDetails(String(req.params.id));
    if (!details) {
      res.status(404).json({ error: 'Investigation not found' });
      return;
    }
    res.json(details);
  });

  router.get('/investigations/:id/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    subscribeInvestigationStream(String(req.params.id), res);
  });

  // Findings
  router.get('/findings', (req: Request, res: Response) => {
    res.json(
      FindingService.list({
        repositoryId: typeof req.query.repositoryId === 'string' ? req.query.repositoryId : undefined,
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      })
    );
  });

  router.get('/findings/:id', (req: Request, res: Response) => {
    const f = FindingService.getById(String(req.params.id));
    if (!f) {
      res.status(404).json({ error: 'Finding not found' });
      return;
    }
    res.json(f);
  });

  router.post('/findings/:id/repair', (req: Request, res: Response) => {
    try {
      const plan = FindingService.generateRepairForFinding(String(req.params.id));
      const full = RepairService.list(plan.repositoryId).find((p) => p.id === plan.id);
      res.status(201).json(full || plan);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Repairs & Approvals
  router.get('/repairs', (req: Request, res: Response) => {
    const repositoryId = typeof req.query.repositoryId === 'string' ? req.query.repositoryId : undefined;
    res.json(RepairService.list(repositoryId));
  });

  router.post('/approvals/:id/decide', (req: Request, res: Response) => {
    try {
      const { decision, comment } = req.body as {
        decision?: 'approved' | 'rejected';
        comment?: string;
      };
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
        return;
      }
      const approval = ApprovalService.decide(String(req.params.id), decision, comment);
      res.json(approval);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/repairs/:id/apply', async (req: Request, res: Response) => {
    try {
      const result = await RepairService.applyApprovedRepair(String(req.params.id));
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Verifications
  router.get('/verifications', (req: Request, res: Response) => {
    const repositoryId = typeof req.query.repositoryId === 'string' ? req.query.repositoryId : undefined;
    res.json(VerificationService.list(repositoryId));
  });

  router.post('/verifications/:repairPlanId/run', async (req: Request, res: Response) => {
    try {
      const run = await VerificationService.runInIsolatedWorkspace(String(req.params.repairPlanId));
      res.json(run);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Audit Logs & Safety Policy Probe
  router.get('/audit-logs', (req: Request, res: Response) => {
    const parsed = req.query.limit ? Number(req.query.limit) : 100;
    const limit = Math.max(1, Math.min(500, Number.isFinite(parsed) ? Math.trunc(parsed) : 100));
    const repositoryId = typeof req.query.repositoryId === 'string' ? req.query.repositoryId : undefined;
    res.json(AuditService.list(limit, repositoryId));
  });

  router.post('/safety/probe', (req: Request, res: Response) => {
    try {
      const { action, repositoryId } = req.body as { action?: string; repositoryId?: string };
      PermissionGuard.assertActionAllowed(action || 'push_branch', {
        repositoryId: repositoryId ?? null,
        actor: 'SafetyPolicyProbe',
      });
      res.json({ allowed: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Benchmarks
  router.get('/benchmarks', (_req: Request, res: Response) => {
    res.json(BenchmarkService.listRuns());
  });

  router.post('/benchmarks/run', async (_req: Request, res: Response) => {
    try {
      const result = await BenchmarkService.runSuite();
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // API Documentation endpoint
  router.get('/docs', (_req: Request, res: Response) => {
    res.json({
      service: 'RASTREA API',
      version: '1.0.0',
      agentTools: AGENT_TOOL_NAMES,
      endpoints: [
        'GET /api/health',
        'GET /api/overview',
        'GET /api/repositories',
        'POST /api/repositories/git',
        'POST /api/repositories/upload',
        'GET /api/repositories/:id',
        'POST /api/repositories/:id/index',
        'POST /api/repositories/:id/search',
        'GET /api/repositories/:id/graph',
        'POST /api/repositories/:id/graph/build',
        'GET /api/investigations',
        'POST /api/investigations',
        'GET /api/investigations/:id',
        'GET /api/investigations/:id/stream',
        'GET /api/findings',
        'GET /api/findings/:id',
        'POST /api/findings/:id/repair',
        'GET /api/repairs',
        'POST /api/approvals/:id/decide',
        'POST /api/repairs/:id/apply',
        'GET /api/verifications',
        'POST /api/verifications/:repairPlanId/run',
        'GET /api/audit-logs',
        'POST /api/safety/probe',
        'GET /api/benchmarks',
        'POST /api/benchmarks/run',
      ],
    });
  });

  return router;
}
