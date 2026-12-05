import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Ban,
  FolderGit2,
  ShieldBan,
  LayoutTemplate,
  Server,
  KeyRound,
  Database,
  FlaskConical,
  ArrowLeftRight,
  Users,
  ShieldCheck,
  Activity,
  Layers,
  TrendingDown,
  TrendingUp,
  BarChart3,
  Download,
  ChevronDown,
  FileJson,
  FileSpreadsheet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import layerBlueprintImg from '../assets/images/overview_layer_blueprint_1796375081370.jpg';
import { HelpTip } from './HelpTip';
import type {
  AuditLog,
  BenchmarkMetrics,
  Finding,
  FindingsTrendPoint,
  OverviewStats,
  Repository,
  VerificationRun,
} from '../../shared/types';

interface OverviewViewProps {
  stats: OverviewStats | null;
  findingsTrend?: FindingsTrendPoint[];
  recentLogs: AuditLog[];
  latestBenchmark: BenchmarkMetrics | null;
  repositories: Repository[];
  findings: Finding[];
  verifications?: VerificationRun[];
  runningBenchmark: boolean;
  onRunBenchmark: () => void;
  onNavigate: (tab: string) => void;
  onStartQuickInvestigation: (repoId: string) => void;
}

const LAYERS = [
  {
    id: 'frontend',
    title: 'Client Guards',
    detail: 'Extracts React route guards, conditional controls, and client role checks.',
    icon: LayoutTemplate,
  },
  {
    id: 'backend',
    title: 'Backend Routes',
    detail: 'Maps Express and FastAPI endpoints to required permission assertions.',
    icon: Server,
  },
  {
    id: 'auth_service',
    title: 'Middleware & Roles',
    detail: 'Reconciles role matrices, middleware decorators, and claim definitions.',
    icon: KeyRound,
  },
  {
    id: 'database',
    title: 'Database RLS',
    detail: 'Compares PostgreSQL CREATE POLICY clauses against API mutation routes.',
    icon: Database,
  },
  {
    id: 'test',
    title: 'Regression Suite',
    detail: 'Runs node --test suites inside isolated workspace copies before approval.',
    icon: FlaskConical,
  },
] as const;

const ENFORCED_RULES = [
  {
    title: 'UI-to-API Parity',
    rule: 'Privileged client routes and actions must resolve to matching backend authorization guards.',
    target: 'findings',
    icon: ArrowLeftRight,
  },
  {
    title: 'Row-Level Policy Alignment',
    rule: 'PostgreSQL SELECT, UPDATE, and DELETE policies cannot permit roles blocked at the API tier.',
    target: 'findings',
    icon: Database,
  },
  {
    title: 'Role Vocabulary Sync',
    rule: 'Middleware claim checks and role enums must use consistent canonical identifiers.',
    target: 'findings',
    icon: Users,
  },
  {
    title: 'Isolated Sandbox Verification',
    rule: 'Generated patches run against isolated repository copies before review sign-off.',
    target: 'verification',
    icon: ShieldCheck,
  },
];

const RESOLVED_STATUSES = new Set(['repaired', 'verified', 'dismissed']);

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: FindingsTrendPoint;
  }>;
}

const FindingsTrendTooltip: React.FC<TrendTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-2 text-[11px] shadow-sm">
      <div className="font-medium text-zinc-900 dark:text-zinc-100 font-mono mb-1">
        {pt.label} · {pt.date}
      </div>
      <div className="flex items-center justify-between gap-4 text-zinc-600 dark:text-zinc-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-0.5 bg-red-600 dark:bg-red-400 inline-block" />
          Open findings
        </span>
        <span className="font-mono tabular-nums font-medium text-zinc-950 dark:text-white">
          {pt.openFindings}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-zinc-600 dark:text-zinc-300 mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-0.5 bg-emerald-600 dark:bg-emerald-400 inline-block" />
          Verified / repaired
        </span>
        <span className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
          {pt.resolvedFindings}
        </span>
      </div>
    </div>
  );
};

interface SeverityBucket {
  key: 'critical' | 'high' | 'medium' | 'low';
  severity: string;
  count: number;
  openCount: number;
  resolvedCount: number;
  color: string;
  textClass: string;
}

interface SeverityTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: SeverityBucket;
  }>;
}

const SeverityTooltip: React.FC<SeverityTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-2 text-[11px] shadow-sm">
      <div className="font-medium text-zinc-900 dark:text-zinc-100 mb-1 flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-xs inline-block"
          style={{ backgroundColor: item.color }}
        />
        {item.severity} Severity
      </div>
      <div className="flex items-center justify-between gap-4 text-zinc-600 dark:text-zinc-300">
        <span>Total findings</span>
        <span className="font-mono tabular-nums font-medium text-zinc-950 dark:text-white">
          {item.count}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-zinc-600 dark:text-zinc-300 mt-0.5">
        <span>Open</span>
        <span className="font-mono tabular-nums font-medium text-red-600 dark:text-red-400">
          {item.openCount}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-zinc-600 dark:text-zinc-300 mt-0.5">
        <span>Verified / repaired</span>
        <span className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
          {item.resolvedCount}
        </span>
      </div>
    </div>
  );
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  findingsTrend,
  recentLogs,
  latestBenchmark,
  repositories,
  findings,
  verifications = [],
  runningBenchmark,
  onRunBenchmark,
  onNavigate,
  onStartQuickInvestigation,
}) => {
  const [activeLayer, setActiveLayer] = useState<(typeof LAYERS)[number]['id']>('backend');
  const [blueprintError, setBlueprintError] = useState(false);
  const [reportMenuOpen, setReportMenuOpen] = useState(false);
  const reportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (reportMenuRef.current && !reportMenuRef.current.contains(e.target as Node)) {
        setReportMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const selectedLayer = LAYERS.find((l) => l.id === activeLayer) || LAYERS[0];
  const SelectedLayerIcon = selectedLayer.icon;

  const layerFindingCounts = useMemo(() => {
    const counts: Record<string, number> = {
      frontend: 0,
      backend: 0,
      auth_service: 0,
      database: 0,
      test: 0,
    };
    for (const f of findings) {
      for (const ev of f.evidence || []) {
        if (ev.layer in counts) {
          counts[ev.layer] += 1;
        }
      }
    }
    return counts;
  }, [findings]);

  const maxLayerHits = useMemo(
    () => Math.max(1, ...Object.values(layerFindingCounts)),
    [layerFindingCounts]
  );

  const findingsByRepo = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of findings) {
      map.set(f.repositoryId, (map.get(f.repositoryId) ?? 0) + 1);
    }
    return map;
  }, [findings]);

  const trendSeries = useMemo<FindingsTrendPoint[]>(() => {
    if (Array.isArray(findingsTrend) && findingsTrend.length === 7) {
      return findingsTrend;
    }

    const latestPassedByRepo = new Map<string, string>();
    for (const v of verifications) {
      if (v.status === 'passed' && v.executedAt) {
        const day = v.executedAt.slice(0, 10);
        const existing = latestPassedByRepo.get(v.repositoryId);
        if (!existing || day < existing) {
          latestPassedByRepo.set(v.repositoryId, day);
        }
      }
    }

    const now = new Date();
    const out: FindingsTrendPoint[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
      const dayIso = dt.toISOString().slice(0, 10);
      const label =
        offset === 0
          ? 'Today'
          : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

      let openFindings = 0;
      let resolvedFindings = 0;
      for (const f of findings) {
        const openedDay = (f.createdAt || dayIso).slice(0, 10);
        if (openedDay > dayIso) continue;
        const isResolved = RESOLVED_STATUSES.has(f.status);
        const resolvedDay = isResolved
          ? latestPassedByRepo.get(f.repositoryId) || openedDay
          : null;
        if (isResolved && resolvedDay && resolvedDay <= dayIso) {
          resolvedFindings += 1;
        } else {
          openFindings += 1;
        }
      }

      out.push({
        date: dayIso,
        label,
        openFindings,
        resolvedFindings,
        totalFindings: openFindings + resolvedFindings,
      });
    }
    return out;
  }, [findingsTrend, findings, verifications]);

  const latestPoint = trendSeries[trendSeries.length - 1] ?? {
    date: '',
    label: 'Today',
    openFindings: 0,
    resolvedFindings: 0,
    totalFindings: 0,
  };
  const earliestPoint = trendSeries[0] ?? latestPoint;
  const openDelta = latestPoint.openFindings - earliestPoint.openFindings;
  const hasTrendActivity = trendSeries.some((p) => p.totalFindings > 0);
  const postureImproving =
    hasTrendActivity && (latestPoint.resolvedFindings > 0 || openDelta < 0);

  const severityBuckets = useMemo<SeverityBucket[]>(() => {
    const defs: Array<{
      key: SeverityBucket['key'];
      severity: string;
      color: string;
      textClass: string;
    }> = [
      { key: 'critical', severity: 'Critical', color: '#DC2626', textClass: 'text-red-600 dark:text-red-400' },
      { key: 'high', severity: 'High', color: '#D97706', textClass: 'text-amber-600 dark:text-amber-400' },
      { key: 'medium', severity: 'Medium', color: '#2563EB', textClass: 'text-blue-600 dark:text-blue-400' },
      { key: 'low', severity: 'Low', color: '#71717A', textClass: 'text-zinc-600 dark:text-zinc-400' },
    ];

    const counts: Record<SeverityBucket['key'], { total: number; open: number; resolved: number }> = {
      critical: { total: 0, open: 0, resolved: 0 },
      high: { total: 0, open: 0, resolved: 0 },
      medium: { total: 0, open: 0, resolved: 0 },
      low: { total: 0, open: 0, resolved: 0 },
    };

    for (const f of findings) {
      const bucket = counts[f.severity];
      if (!bucket) continue;
      bucket.total += 1;
      if (RESOLVED_STATUSES.has(f.status)) {
        bucket.resolved += 1;
      } else {
        bucket.open += 1;
      }
    }

    return defs.map((d) => ({
      ...d,
      count: counts[d.key].total,
      openCount: counts[d.key].open,
      resolvedCount: counts[d.key].resolved,
    }));
  }, [findings]);

  const highPriorityOpenCount = useMemo(
    () =>
      severityBuckets
        .filter((b) => b.key === 'critical' || b.key === 'high')
        .reduce((acc, b) => acc + b.openCount, 0),
    [severityBuckets]
  );

  const triggerDownload = (content: string, mimeType: string, filename: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setReportMenuOpen(false);
  };

  const handleExportJson = () => {
    const repoNames = new Map(repositories.map((r) => [r.id, r.name]));
    const payload = {
      generatedAt: new Date().toISOString(),
      application: 'RASTREA',
      dashboardStats: stats ?? {
        connectedRepositories: repositories.length,
        indexedSourceLines: 0,
        activeInvestigations: 0,
        confirmedFindings: 0,
        unverifiedHypotheses: 0,
        approvedRepairs: 0,
        successfulVerificationRate: 0,
        unsafeActionsBlocked: 0,
      },
      findingsTrend7d: trendSeries,
      severityDistribution: severityBuckets.map((b) => ({
        severity: b.severity,
        total: b.count,
        open: b.openCount,
        verifiedOrRepaired: b.resolvedCount,
      })),
      findingsSummary: findings.map((f) => ({
        id: f.id,
        repositoryId: f.repositoryId,
        repositoryName: repoNames.get(f.repositoryId) || f.repositoryId,
        ruleId: f.ruleId,
        category: f.category,
        title: f.title,
        severity: f.severity,
        status: f.status,
        isHypothesis: f.isHypothesis,
        confidence: f.confidence,
        affectedComponents: f.affectedComponents,
        rootCause: f.rootCause,
        createdAt: f.createdAt,
      })),
      benchmarkMetrics: latestBenchmark,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
      `rastrea-audit-report-${stamp}.json`
    );
  };

  const handleExportCsv = () => {
    const escapeCell = (val: unknown): string => {
      if (typeof val === 'number' || typeof val === 'boolean') return String(val);
      const raw = String(val ?? '');
      const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const row = (cells: unknown[]) => cells.map(escapeCell).join(',');

    const repoNames = new Map(repositories.map((r) => [r.id, r.name]));
    const lines: string[] = [];

    lines.push(row(['SECTION', 'METRIC', 'VALUE', 'NOTES']));
    lines.push(row(['Dashboard Stats', 'Generated At', new Date().toISOString(), 'UTC']));
    lines.push(row(['Dashboard Stats', 'Connected Repositories', stats?.connectedRepositories ?? 0, '']));
    lines.push(row(['Dashboard Stats', 'Indexed Source Lines', stats?.indexedSourceLines ?? 0, 'LOC']));
    lines.push(row(['Dashboard Stats', 'Confirmed Findings', stats?.confirmedFindings ?? 0, '']));
    lines.push(row(['Dashboard Stats', 'Unverified Hypotheses', stats?.unverifiedHypotheses ?? 0, '']));
    lines.push(row(['Dashboard Stats', 'Approved Repairs', stats?.approvedRepairs ?? 0, '']));
    lines.push(row(['Dashboard Stats', 'Verification Pass Rate (%)', stats?.successfulVerificationRate ?? 0, '']));
    lines.push(row(['Dashboard Stats', 'Unsafe Actions Blocked', stats?.unsafeActionsBlocked ?? 0, 'PermissionGuard']));
    lines.push('');

    lines.push(row(['SEVERITY', 'TOTAL', 'OPEN', 'VERIFIED_OR_REPAIRED']));
    for (const b of severityBuckets) {
      lines.push(row([b.severity, b.count, b.openCount, b.resolvedCount]));
    }
    lines.push('');

    lines.push(row(['BENCHMARK_METRIC', 'VALUE', 'RUN_AT', 'FIXTURES_EVALUATED']));
    if (latestBenchmark) {
      lines.push(row(['Precision', `${(latestBenchmark.precision * 100).toFixed(1)}%`, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
      lines.push(row(['Recall', `${(latestBenchmark.recall * 100).toFixed(1)}%`, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
      lines.push(row(['Evidence Accuracy', `${(latestBenchmark.evidenceAccuracy * 100).toFixed(1)}%`, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
      lines.push(row(['Repair Success Rate', `${(latestBenchmark.repairSuccessRate * 100).toFixed(1)}%`, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
      lines.push(row(['Regression Test Pass Rate', `${(latestBenchmark.regressionTestPassRate * 100).toFixed(1)}%`, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
      lines.push(row(['Average Investigation Duration (ms)', latestBenchmark.avgInvestigationMs, latestBenchmark.runAt, latestBenchmark.fixturesEvaluated]));
    } else {
      lines.push(row(['No benchmark run recorded', '', '', 0]));
    }
    lines.push('');

    lines.push(
      row([
        'FINDING_ID',
        'REPOSITORY',
        'RULE_ID',
        'CATEGORY',
        'SEVERITY',
        'STATUS',
        'CONFIDENCE',
        'TITLE',
        'CREATED_AT',
      ])
    );
    for (const f of findings) {
      lines.push(
        row([
          f.id,
          repoNames.get(f.repositoryId) || f.repositoryId,
          f.ruleId,
          f.category,
          f.severity,
          f.status,
          f.confidence,
          f.title,
          f.createdAt,
        ])
      );
    }

    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      lines.join('\r\n'),
      'text/csv;charset=utf-8',
      `rastrea-audit-report-${stamp}.csv`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex items-center justify-center shrink-0 mt-0.5">
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
                Overview
              </h1>
              <HelpTip
                title="Overview Dashboard"
                description="Your main summary of connected codebases, permission issues found, and verified fixes. Click any step below or the ! icons to see how each part works."
              />
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Security posture, findings, and sandbox verification.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div ref={reportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setReportMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={reportMenuOpen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-zinc-500" />
              Download Report
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {reportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-48 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] shadow-lg py-1 z-40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportJson}
                  className="w-full px-3 py-2 text-left text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <div className="font-medium">Export JSON</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Structured bundle
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCsv}
                  className="w-full px-3 py-2 text-left text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-medium">Export CSV</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Spreadsheet table
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={onRunBenchmark}
            disabled={runningBenchmark}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningBenchmark ? 'Running...' : 'Run Benchmark'}
          </button>
        </div>
      </div>

      {/* Simple 4-Step Quick Workflow Strip */}
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onNavigate('repositories')}
            className="text-left px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">1. Add Repo</div>
            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
              Connect or upload code
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              repositories[0]
                ? onStartQuickInvestigation(repositories[0].id)
                : onNavigate('investigations')
            }
            className="text-left px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">2. Run Scan</div>
            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
              Check permission rules
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('findings')}
            className="text-left px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">3. Fix Issues</div>
            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
              Review &amp; approve diffs
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verification')}
            className="text-left px-3 py-2 rounded-md bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">4. Run Tests</div>
            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
              Verify in sandbox
            </div>
          </button>
        </div>
      </section>

      {/* Top Summary Strip + Attached 7-Day Authorization Findings Sparkline */}
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] divide-y divide-zinc-200 dark:divide-zinc-800">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
          <div className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Repositories</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-zinc-950 dark:text-white">
                {stats?.connectedRepositories ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {(stats?.indexedSourceLines ?? 0).toLocaleString()} LOC indexed
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/70 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
          </div>

          <div className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Confirmed Findings</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-red-600 dark:text-red-400">
                {stats?.confirmedFindings ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {stats?.unverifiedHypotheses ?? 0} awaiting review
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
            </div>
          </div>

          <div className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Verification Pass Rate</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats?.successfulVerificationRate ?? 0}%
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {stats?.approvedRepairs ?? 0} patches approved
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>

          <div className="p-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Blocked Actions</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-zinc-950 dark:text-white">
                {stats?.unsafeActionsBlocked ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                safety guard blocks
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/70 flex items-center justify-center shrink-0">
              <ShieldBan className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
            </div>
          </div>
        </div>

        {/* 7-Day Authorization Findings Trend Sparkline */}
        <div className="px-4 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                  postureImproving
                    ? 'bg-emerald-500/10 border-emerald-500/20'
                    : hasTrendActivity
                    ? 'bg-amber-500/10 border-amber-500/20'
                    : 'bg-zinc-100 dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700/70'
                }`}
              >
                {postureImproving ? (
                  <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : hasTrendActivity ? (
                  <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Activity className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                    Authorization Findings (7-Day Trend)
                  </span>
                  <HelpTip
                    title="7-Day Findings Trend"
                    description="Tracks unresolved security gaps (red) against verified fixes (green) over the past week so you can see security posture improving over time."
                  />
                  {hasTrendActivity && (
                    <span
                      className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                        postureImproving
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {postureImproving ? 'Posture improving' : 'Remediation pending'}
                    </span>
                  )}
                </div>

                {hasTrendActivity ? (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span className="font-mono tabular-nums">
                      <span className="inline-block w-2 h-0.5 bg-red-600 dark:bg-red-400 align-middle mr-1.5" />
                      {latestPoint.openFindings} open
                    </span>
                    <span className="font-mono tabular-nums">
                      <span className="inline-block w-2 h-0.5 bg-emerald-600 dark:bg-emerald-400 align-middle mr-1.5" />
                      {latestPoint.resolvedFindings} verified
                    </span>
                  </div>
                ) : (
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>No audits recorded yet</span>
                    <span aria-hidden="true">·</span>
                    <button
                      onClick={() =>
                        repositories[0]
                          ? onStartQuickInvestigation(repositories[0].id)
                          : onRunBenchmark()
                      }
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      Run Audit
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 w-full min-w-0 h-16">
            <ResponsiveContainer width="100%" height={64} minWidth={0}>
              <AreaChart data={trendSeries} margin={{ top: 6, right: 8, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="rastreaOpenFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#DC2626" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#DC2626" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="rastreaResolvedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#16A34A" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#16A34A" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  height={16}
                  tick={{ fontSize: 10, fill: '#71717a' }}
                />
                <YAxis hide domain={[0, (max: number) => Math.max(2, max + 1)]} />
                <Tooltip
                  content={<FindingsTrendTooltip />}
                  cursor={{ stroke: '#71717a', strokeWidth: 1, strokeDasharray: '3 3' }}
                />
                <Area
                  type="monotone"
                  dataKey="openFindings"
                  name="Open"
                  stroke="#DC2626"
                  strokeWidth={1.75}
                  fill="url(#rastreaOpenFill)"
                  dot={{ r: 2, fill: '#DC2626', strokeWidth: 0 }}
                  activeDot={{ r: 3.5, fill: '#DC2626' }}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="resolvedFindings"
                  name="Verified"
                  stroke="#16A34A"
                  strokeWidth={1.75}
                  fill="url(#rastreaResolvedFill)"
                  dot={{ r: 2, fill: '#16A34A', strokeWidth: 0 }}
                  activeDot={{ r: 3.5, fill: '#16A34A' }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Main Split: Repositories Table + Severity Bar Chart + Layer Coverage Stage */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          {/* Indexed Repositories Table */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114]">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Indexed Repositories
                </h2>
                <HelpTip
                  title="Indexed Repositories"
                  description="Codebases currently loaded into RASTREA. Click Audit on any row to scan that repository for permission mismatches right away."
                />
              </div>
              <button
                onClick={() => onNavigate('repositories')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-900/40">
                    <th className="py-2.5 px-4 font-medium">Workspace</th>
                    <th className="py-2.5 px-3 font-medium text-right">Files</th>
                    <th className="py-2.5 px-3 font-medium text-right">LOC</th>
                    <th className="py-2.5 px-3 font-medium text-right">Vectors</th>
                    <th className="py-2.5 px-3 font-medium text-right">Findings</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {repositories.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-zinc-500">
                        No repositories indexed yet.
                      </td>
                    </tr>
                  ) : (
                    repositories.map((repo) => {
                      const count = findingsByRepo.get(repo.id) ?? 0;
                      return (
                        <tr
                          key={repo.id}
                          className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-start gap-2.5">
                              <div className="w-7 h-7 rounded-md bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/70 flex items-center justify-center shrink-0 mt-0.5">
                                {repo.isSyntheticFixture ? (
                                  <FlaskConical className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                ) : (
                                  <FolderGit2 className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-zinc-950 dark:text-zinc-100 truncate">
                                  {repo.name}
                                </div>
                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">
                                  {repo.isSyntheticFixture ? 'Executable fixture' : repo.sourceType}
                                  {repo.frameworks.length > 0 ? ` · ${repo.frameworks.join(', ')}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                            {repo.totalFiles}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                            {repo.relevantLines}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                            {repo.sieIndexedCount}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <span
                              className={
                                count > 0
                                  ? 'text-red-600 dark:text-red-400 font-medium'
                                  : 'text-zinc-500'
                              }
                            >
                              {count}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => onStartQuickInvestigation(repo.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Audit
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Findings by Severity Bar Chart */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114]">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Findings by Severity
                </h2>
                <HelpTip
                  title="Findings by Severity"
                  description="Groups discovered authorization bugs by urgency (Critical, High, Medium, Low). Fix Critical and High issues first to reduce immediate risk."
                />
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                  {findings.length} total · {highPriorityOpenCount} critical/high open
                </span>
                <button
                  onClick={() => onNavigate('findings')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inspect Queue
                </button>
              </div>
            </div>

            <div className="p-4">
              {findings.length === 0 && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span>Run an audit to populate severity counts.</span>
                  <button
                    onClick={() =>
                      repositories[0]
                        ? onStartQuickInvestigation(repositories[0].id)
                        : onRunBenchmark()
                    }
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                  >
                    Run Audit
                  </button>
                </div>
              )}
              <div className="w-full min-w-0 h-44">
                <ResponsiveContainer width="100%" height={176} minWidth={0}>
                  <BarChart
                    data={severityBuckets}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="3 3"
                      stroke="rgba(113, 113, 122, 0.2)"
                    />
                    <XAxis
                      dataKey="severity"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#71717a' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      width={32}
                      tick={{ fontSize: 11, fill: '#71717a' }}
                      domain={[0, (max: number) => Math.max(3, max + 1)]}
                    />
                    <Tooltip
                      content={<SeverityTooltip />}
                      cursor={{ fill: 'rgba(113, 113, 122, 0.08)' }}
                    />
                    <Bar
                      dataKey="count"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={48}
                      isAnimationActive={false}
                    >
                      {severityBuckets.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30">
              {severityBuckets.map((bucket) => (
                <div key={bucket.key} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {bucket.severity}
                    </div>
                    <div className={`text-sm font-mono tabular-nums font-semibold ${bucket.textClass}`}>
                      {bucket.count}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {bucket.openCount} open
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Cross-Layer Architecture Stage + Rules */}
        <div className="xl:col-span-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
          {/* Compact Isometric Architectural Visual Header */}
          <div className="relative h-44 bg-[#0D1017] overflow-hidden">
            {!blueprintError ? (
              <img
                src={layerBlueprintImg}
                alt="Five-layer authorization architecture stack across UI, API, middleware, database RLS, and verification tests"
                referrerPolicy="no-referrer"
                onError={() => setBlueprintError(true)}
                className="w-full h-full object-cover object-center opacity-90"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-zinc-900">
                <Layers className="w-10 h-10 text-blue-500/40" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-transparent" />
            <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-blue-600/20 border border-blue-400/30 flex items-center justify-center shrink-0">
                  <SelectedLayerIcon className="w-4 h-4 text-blue-300" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    {selectedLayer.title}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-blue-300">
                    {layerFindingCounts[selectedLayer.id] || 0} evidence hits mapped
                  </div>
                </div>
              </div>
              <button
                onClick={() => onNavigate('graph')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-blue-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Topology
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Layer Coverage
              </h2>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-md bg-zinc-100 dark:bg-zinc-900">
              {LAYERS.map((layer) => {
                const LayerIcon = layer.icon;
                const isSelected = layer.id === activeLayer;
                return (
                  <button
                    key={layer.id}
                    onClick={() => setActiveLayer(layer.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-medium shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <LayerIcon className="w-3.5 h-3.5" />
                    {layer.title}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {selectedLayer.detail}
              </p>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                  <span>Layer Evidence Density</span>
                  <span className="tabular-nums">
                    {layerFindingCounts[selectedLayer.id] || 0} / {maxLayerHits} max
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-150"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(((layerFindingCounts[selectedLayer.id] || 0) / maxLayerHits) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {ENFORCED_RULES.map((item) => {
              const RuleIcon = item.icon;
              return (
                <button
                  key={item.title}
                  onClick={() => onNavigate(item.target)}
                  className="w-full px-4 py-3 text-left flex items-start justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <RuleIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100">
                        {item.title}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                        {item.rule}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Split: Benchmark Results + Recent Audit Events */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Benchmark Suite
              </h2>
            </div>
            {latestBenchmark && (
              <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                Last run {new Date(latestBenchmark.runAt).toLocaleString()}
              </span>
            )}
          </div>

          {!latestBenchmark ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <Play className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
                Run the benchmark to measure detection accuracy and test pass rates.
              </p>
              <button
                onClick={onRunBenchmark}
                disabled={runningBenchmark}
                className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                {runningBenchmark ? 'Running...' : 'Run Benchmark'}
              </button>
            </div>
          ) : (
            <div>
              <div className="grid grid-cols-3 sm:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-zinc-200 dark:divide-zinc-800 border-b border-zinc-200 dark:border-zinc-800">
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Precision</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-zinc-950 dark:text-white mt-0.5">
                    {(latestBenchmark.precision * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Recall</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-zinc-950 dark:text-white mt-0.5">
                    {(latestBenchmark.recall * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Evidence</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-zinc-950 dark:text-white mt-0.5">
                    {(latestBenchmark.evidenceAccuracy * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Repaired</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-zinc-950 dark:text-white mt-0.5">
                    {(latestBenchmark.repairSuccessRate * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Tests Pass</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {(latestBenchmark.regressionTestPassRate * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-zinc-500">Duration</div>
                  <div className="text-base font-mono tabular-nums font-semibold text-zinc-950 dark:text-white mt-0.5">
                    {latestBenchmark.avgInvestigationMs}ms
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-900/40">
                      <th className="py-2.5 px-4 font-medium">Fixture</th>
                      <th className="py-2.5 px-3 font-medium">Expected Class</th>
                      <th className="py-2.5 px-3 font-medium">Detected</th>
                      <th className="py-2.5 px-3 font-medium">Repaired</th>
                      <th className="py-2.5 px-3 font-medium">Verified</th>
                      <th className="py-2.5 px-4 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {latestBenchmark.details.map((row) => (
                      <tr key={row.fixtureName}>
                        <td className="py-2.5 px-4 font-medium text-zinc-950 dark:text-zinc-100">
                          {row.fixtureName}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-zinc-600 dark:text-zinc-400">
                          {row.expectedCategory}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.detected ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Yes
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                              <ShieldAlert className="w-3.5 h-3.5" /> No
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.repaired ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Applied</span>
                          ) : (
                            <span className="text-zinc-500">Skipped</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.verified ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                              <Ban className="w-3.5 h-3.5" /> Failed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-500">
                          {row.durationMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Recent Audit Events + Runtime Summary */}
        <div className="xl:col-span-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-zinc-500" />
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Recent Audit Events
              </h2>
            </div>
            <button
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All
            </button>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 max-h-[340px] overflow-y-auto">
            {recentLogs.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500 text-center">No audit events recorded yet.</div>
            ) : (
              recentLogs.slice(0, 7).map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                      {log.decision === 'blocked' ? (
                        <ShieldBan className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : log.decision === 'approved' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )}
                      {log.actionType}
                    </span>
                    <span
                      className={`font-mono uppercase text-[11px] ${
                        log.decision === 'blocked'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : log.decision === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : log.decision === 'rejected'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-zinc-500'
                      }`}
                    >
                      {log.decision}
                    </span>
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-400 line-clamp-2 pl-5">{log.details}</p>
                  <div className="text-[11px] font-mono tabular-nums text-zinc-500 pl-5">
                    {log.actor} · {new Date(log.createdAt).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
