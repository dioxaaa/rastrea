import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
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
import layerClientGuardsImg from '../assets/images/layer_client_guards_1796474008309.jpg';
import layerBackendRoutesImg from '../assets/images/layer_backend_routes_1796474009794.jpg';
import layerMiddlewareRolesImg from '../assets/images/layer_middleware_roles_1796474008309.jpg';
import layerDatabaseRlsImg from '../assets/images/layer_database_rls_1796474009759.jpg';
import layerRegressionSuiteImg from '../assets/images/layer_regression_suite_1796474010265.jpg';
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
    image: layerClientGuardsImg,
    imageAlt: 'Five-layer authorization stack highlighting the Client Guards UI layer in teal',
  },
  {
    id: 'backend',
    title: 'Backend Routes',
    detail: 'Maps Express and FastAPI endpoints to required permission assertions.',
    icon: Server,
    image: layerBackendRoutesImg,
    imageAlt: 'Five-layer authorization stack highlighting the Backend Routes API layer in teal',
  },
  {
    id: 'auth_service',
    title: 'Middleware & Roles',
    detail: 'Reconciles role matrices, middleware decorators, and claim definitions.',
    icon: KeyRound,
    image: layerMiddlewareRolesImg,
    imageAlt: 'Five-layer authorization stack highlighting the Middleware and Roles security layer in teal',
  },
  {
    id: 'database',
    title: 'Database RLS',
    detail: 'Compares PostgreSQL CREATE POLICY clauses against API mutation routes.',
    icon: Database,
    image: layerDatabaseRlsImg,
    imageAlt: 'Five-layer authorization stack highlighting the Database RLS policy layer in emerald teal',
  },
  {
    id: 'test',
    title: 'Regression Suite',
    detail: 'Runs node --test suites inside isolated workspace copies before approval.',
    icon: FlaskConical,
    image: layerRegressionSuiteImg,
    imageAlt: 'Five-layer authorization stack highlighting the Regression Suite sandbox base in emerald teal',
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
    <div className="rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] px-2.5 py-2 text-[11px] shadow-sm">
      <div className="font-medium text-[#0B1722] dark:text-[#EFF6F8] font-mono mb-1">
        {pt.label} · {pt.date}
      </div>
      <div className="flex items-center justify-between gap-4 text-[#486274] dark:text-[#9BB3C4]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-0.5 bg-red-600 dark:bg-red-400 inline-block" />
          Open findings
        </span>
        <span className="font-mono tabular-nums font-medium text-[#0B1722] dark:text-white">
          {pt.openFindings}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#486274] dark:text-[#9BB3C4] mt-0.5">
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
    <div className="rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] px-2.5 py-2 text-[11px] shadow-sm">
      <div className="font-medium text-[#0B1722] dark:text-[#EFF6F8] mb-1 flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-xs inline-block"
          style={{ backgroundColor: item.color }}
        />
        {item.severity} Severity
      </div>
      <div className="flex items-center justify-between gap-4 text-[#486274] dark:text-[#9BB3C4]">
        <span>Total findings</span>
        <span className="font-mono tabular-nums font-medium text-[#0B1722] dark:text-white">
          {item.count}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#486274] dark:text-[#9BB3C4] mt-0.5">
        <span>Open</span>
        <span className="font-mono tabular-nums font-medium text-red-600 dark:text-red-400">
          {item.openCount}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#486274] dark:text-[#9BB3C4] mt-0.5">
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
  const [failedLayerImages, setFailedLayerImages] = useState<Record<string, boolean>>({});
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
      { key: 'medium', severity: 'Medium', color: 'var(--accent-secondary)', textClass: 'text-teal-700 dark:text-teal-400' },
      { key: 'low', severity: 'Low', color: '#64748B', textClass: 'text-[#486274] dark:text-[#89A4B8]' },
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
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
            <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                Overview
              </h1>
              <HelpTip
                title="Overview Dashboard"
                description="Your main summary of connected codebases, permission issues found, and verified fixes. Click any step below or the ! icons to see how each part works."
              />
            </div>
            <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#0B1722] dark:text-[#DCE9F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
              Download Report
              <ChevronDown className="w-3.5 h-3.5 text-[#6A8396]" />
            </button>

            {reportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-48 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] shadow-lg py-1 z-40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportJson}
                  className="w-full px-3 py-2 text-left text-xs text-[#0B1722] dark:text-[#EFF6F8] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <div>
                    <div className="font-medium">Export JSON</div>
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                      Structured bundle
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportCsv}
                  className="w-full px-3 py-2 text-left text-xs text-[#0B1722] dark:text-[#EFF6F8] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-medium">Export CSV</div>
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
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
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningBenchmark ? 'Running...' : 'Run Benchmark'}
          </button>
        </div>
      </div>

      {/* Interactive 4-Step Quick Workflow Strip */}
      <section className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('repositories')}
            className="group text-left px-2.5 py-2 rounded-md border border-transparent hover:border-teal-500/35 bg-[#F7FAFB] dark:bg-[#132333]/65 hover:bg-teal-500/8 dark:hover:bg-teal-400/10 transition-all duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-medium">
                01. Add Repo
              </span>
              <ArrowRight className="w-3 h-3 text-teal-600 dark:text-teal-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate mt-0.5">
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
            className="group text-left px-2.5 py-2 rounded-md border border-transparent hover:border-teal-500/35 bg-[#F7FAFB] dark:bg-[#132333]/65 hover:bg-teal-500/8 dark:hover:bg-teal-400/10 transition-all duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-medium">
                02. Run Scan
              </span>
              <ArrowRight className="w-3 h-3 text-teal-600 dark:text-teal-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate mt-0.5">
              Check permission rules
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('findings')}
            className="group text-left px-2.5 py-2 rounded-md border border-transparent hover:border-teal-500/35 bg-[#F7FAFB] dark:bg-[#132333]/65 hover:bg-teal-500/8 dark:hover:bg-teal-400/10 transition-all duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-medium">
                03. Fix Issues
              </span>
              <ArrowRight className="w-3 h-3 text-teal-600 dark:text-teal-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate mt-0.5">
              Review &amp; approve diffs
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('verification')}
            className="group text-left px-2.5 py-2 rounded-md border border-transparent hover:border-emerald-500/35 bg-[#F7FAFB] dark:bg-[#132333]/65 hover:bg-emerald-500/8 dark:hover:bg-emerald-400/10 transition-all duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                04. Run Tests
              </span>
              <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate mt-0.5">
              Verify in sandbox
            </div>
          </button>
        </div>
      </section>

      {/* Top Summary Strip + Attached 7-Day Authorization Findings Sparkline */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="min-h-24 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">Repositories</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-[#0B1722] dark:text-white">
                {stats?.connectedRepositories ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8]">
                {(stats?.indexedSourceLines ?? 0).toLocaleString()} LOC indexed
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-teal-500/10 border border-teal-500/25 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            </div>
          </div>

          <div className="min-h-24 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">Confirmed Findings</div>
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

          <div className="min-h-24 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">Verification Pass Rate</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats?.successfulVerificationRate ?? 0}%
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8]">
                {stats?.approvedRepairs ?? 0} patches approved
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>

          <div className="min-h-24 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-3 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">Blocked Actions</div>
              <div className="mt-1 text-2xl font-display font-semibold tabular-nums text-[#0B1722] dark:text-white">
                {stats?.unsafeActionsBlocked ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-[#5C7688] dark:text-[#89A4B8]">
                safety guard blocks
              </div>
            </div>
            <div className="w-8 h-8 rounded-md bg-[#EBF2F5] dark:bg-[#132333] border border-[#D3E0E6] dark:border-[#1D3244] flex items-center justify-center shrink-0">
              <ShieldBan className="w-4 h-4 text-[#486274] dark:text-[#9BB3C4]" />
            </div>
          </div>
        {/* 7-Day Authorization Findings Trend Sparkline */}
        <div className="col-span-2 sm:col-span-4 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] px-3 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                  postureImproving
                    ? 'bg-emerald-500/10 border-emerald-500/20'
                    : hasTrendActivity
                    ? 'bg-amber-500/10 border-amber-500/20'
                    : 'bg-[#EBF2F5] dark:bg-[#132333] border-[#D3E0E6] dark:border-[#1D3244]'
                }`}
              >
                {postureImproving ? (
                  <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : hasTrendActivity ? (
                  <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Activity className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs font-semibold text-[#0B1722] dark:text-white">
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
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#486274] dark:text-[#89A4B8]">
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
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                    <span>No audits recorded yet</span>
                    <span aria-hidden="true">·</span>
                    <button
                      onClick={() =>
                        repositories[0]
                          ? onStartQuickInvestigation(repositories[0].id)
                          : onRunBenchmark()
                      }
                      className="text-teal-700 dark:text-teal-400 hover:underline font-medium cursor-pointer"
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
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  height={16}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                />
                <YAxis hide domain={[0, (max: number) => Math.max(2, max + 1)]} />
                <Tooltip
                  content={<FindingsTrendTooltip />}
                  cursor={{ stroke: '#64748B', strokeWidth: 1, strokeDasharray: '3 3' }}
                />
                <Area
                  type="monotone"
                  dataKey="openFindings"
                  name="Open"
                  stroke="#DC2626"
                  strokeWidth={1.75}
                  fill="#DC2626"
                  fillOpacity={0.12}
                  dot={{ r: 2, fill: '#DC2626', strokeWidth: 0 }}
                  activeDot={{ r: 3.5, fill: '#DC2626' }}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="resolvedFindings"
                  name="Verified"
                  stroke="var(--chart-positive)"
                  strokeWidth={1.75}
                  fill="var(--chart-positive)"
                  fillOpacity={0.14}
                  dot={{ r: 2, fill: 'var(--chart-positive)', strokeWidth: 0 }}
                  activeDot={{ r: 3.5, fill: 'var(--chart-positive)' }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Main Split: Repositories Table + Severity Bar Chart + Layer Coverage Stage */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        <div className="xl:col-span-7 space-y-3">
          {/* Indexed Repositories Table */}
          <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
            <div className="px-3 py-2.5 border-b border-[#D3E0E6] dark:border-[#1D3244] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
                  Indexed Repositories
                </h2>
                <HelpTip
                  title="Indexed Repositories"
                  description="Codebases currently loaded into RASTREA. Click Audit on any row to scan that repository for permission mismatches right away."
                />
              </div>
              <button
                onClick={() => onNavigate('repositories')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D3E0E6] dark:border-[#1D3244] text-[#5C7688] dark:text-[#89A4B8] bg-[#F7FAFB] dark:bg-[#132333]/65">
                    <th className="py-2.5 px-4 font-medium">Workspace</th>
                    <th className="py-2.5 px-3 font-medium text-right">Files</th>
                    <th className="py-2.5 px-3 font-medium text-right">LOC</th>
                    <th className="py-2.5 px-3 font-medium text-right">Vectors</th>
                    <th className="py-2.5 px-3 font-medium text-right">Findings</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                  {repositories.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-[#5C7688]">
                        No repositories indexed yet.
                      </td>
                    </tr>
                  ) : (
                    repositories.map((repo) => {
                      const count = findingsByRepo.get(repo.id) ?? 0;
                      return (
                        <tr
                          key={repo.id}
                          className="hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50 transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-start gap-2.5">
                              <div className="w-7 h-7 rounded-md bg-[#EBF2F5] dark:bg-[#132333] border border-[#D3E0E6] dark:border-[#1D3244] flex items-center justify-center shrink-0 mt-0.5">
                                {repo.isSyntheticFixture ? (
                                  <FlaskConical className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                ) : (
                                  <FolderGit2 className="w-3.5 h-3.5 text-[#486274] dark:text-[#9BB3C4]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate">
                                  {repo.name}
                                </div>
                                <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8] mt-0.5 line-clamp-1">
                                  {repo.isSyntheticFixture ? 'Executable fixture' : repo.sourceType}
                                  {repo.frameworks.length > 0 ? ` · ${repo.frameworks.join(', ')}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#486274] dark:text-[#89A4B8]">
                            {repo.totalFiles}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#486274] dark:text-[#89A4B8]">
                            {repo.relevantLines}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#486274] dark:text-[#89A4B8]">
                            {repo.sieIndexedCount}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                            <span
                              className={
                                count > 0
                                  ? 'text-red-600 dark:text-red-400 font-medium'
                                  : 'text-[#5C7688]'
                              }
                            >
                              {count}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={() => onStartQuickInvestigation(repo.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:border-teal-600/40 hover:bg-teal-500/8 dark:hover:bg-teal-400/10 text-[#0B1722] dark:text-[#DCE9F0] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Audit
                              <ArrowRight className="w-3 h-3 text-teal-700 dark:text-teal-400" />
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
          <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
            <div className="px-3 py-2.5 border-b border-[#D3E0E6] dark:border-[#1D3244] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
                  Findings by Severity
                </h2>
                <HelpTip
                  title="Findings by Severity"
                  description="Groups discovered authorization bugs by urgency (Critical, High, Medium, Low). Fix Critical and High issues first to reduce immediate risk."
                />
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono tabular-nums text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                  {findings.length} total · {highPriorityOpenCount} critical/high open
                </span>
                <button
                  onClick={() => onNavigate('findings')}
                  className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inspect Queue
                </button>
              </div>
            </div>

            <div className="p-3">
              {findings.length === 0 && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C7688] dark:text-[#89A4B8]">
                  <span>Run an audit to populate severity counts.</span>
                  <button
                    onClick={() =>
                      repositories[0]
                        ? onStartQuickInvestigation(repositories[0].id)
                        : onRunBenchmark()
                    }
                    className="text-teal-700 dark:text-teal-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
                  >
                    Run Audit
                  </button>
                </div>
              )}
              <div className="w-full min-w-0 h-36">
                <ResponsiveContainer width="100%" height={144} minWidth={0}>
                  <BarChart
                    data={severityBuckets}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="3 3"
                      stroke="rgba(100, 116, 139, 0.2)"
                    />
                    <XAxis
                      dataKey="severity"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      width={32}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      domain={[0, (max: number) => Math.max(3, max + 1)]}
                    />
                    <Tooltip
                      content={<SeverityTooltip />}
                      cursor={{ fill: 'rgba(20, 184, 166, 0.08)' }}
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

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] border-t border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333]/50">
              {severityBuckets.map((bucket) => (
                <div key={bucket.key} className="px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                      {bucket.severity}
                    </div>
                    <div className={`text-sm font-mono tabular-nums font-semibold ${bucket.textClass}`}>
                      {bucket.count}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
            <div className="px-3 py-2.5 border-b border-[#D3E0E6] dark:border-[#1D3244] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
                  Benchmark Suite
                </h2>
              </div>
              {latestBenchmark && (
                <span className="text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8]">
                  Last run {new Date(latestBenchmark.runAt).toLocaleString()}
                </span>
              )}
            </div>

            {!latestBenchmark ? (
              <div className="p-8 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                  <Play className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                </div>
                <p className="text-xs text-[#486274] dark:text-[#89A4B8] max-w-md mx-auto">
                  Run the benchmark to measure detection accuracy and test pass rates.
                </p>
                <button
                  onClick={onRunBenchmark}
                  disabled={runningBenchmark}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer transition-colors"
                >
                  {runningBenchmark ? 'Running...' : 'Run Benchmark'}
                </button>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-3 sm:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-[#D3E0E6] dark:divide-[#1D3244] border-b border-[#D3E0E6] dark:border-[#1D3244]">
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Precision</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-[#0B1722] dark:text-white mt-0.5">
                      {(latestBenchmark.precision * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Recall</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-[#0B1722] dark:text-white mt-0.5">
                      {(latestBenchmark.recall * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Evidence</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-[#0B1722] dark:text-white mt-0.5">
                      {(latestBenchmark.evidenceAccuracy * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Repaired</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-[#0B1722] dark:text-white mt-0.5">
                      {(latestBenchmark.repairSuccessRate * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Tests Pass</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {(latestBenchmark.regressionTestPassRate * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Duration</div>
                    <div className="text-base font-mono tabular-nums font-semibold text-[#0B1722] dark:text-white mt-0.5">
                      {latestBenchmark.avgInvestigationMs}ms
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D3E0E6] dark:border-[#1D3244] text-[#5C7688] dark:text-[#89A4B8] bg-[#F7FAFB] dark:bg-[#132333]/65">
                        <th className="py-2.5 px-4 font-medium">Fixture</th>
                        <th className="py-2.5 px-3 font-medium">Expected Class</th>
                        <th className="py-2.5 px-3 font-medium">Outcome</th>
                        <th className="py-2.5 px-4 font-medium text-right">Run Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                      {latestBenchmark.details.map((row) => (
                        <tr key={row.fixtureName} className="hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/40 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                            {row.fixtureName}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#486274] dark:text-[#89A4B8]">
                            {row.expectedCategory}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`benchmark-result ${
                                !row.detected || !row.verified
                                  ? 'benchmark-result-failure'
                                  : !row.repaired
                                  ? 'benchmark-result-warning'
                                  : 'benchmark-result-success'
                              }`}
                              aria-label={`Detection: ${row.detected ? 'detected' : 'not detected'}; repair: ${
                                row.repaired ? 'applied' : 'skipped'
                              }; verification: ${row.verified ? 'verified' : 'failed'}`}
                              title={`Detection: ${row.detected ? 'detected' : 'not detected'}; repair: ${
                                row.repaired ? 'applied' : 'skipped'
                              }; verification: ${row.verified ? 'verified' : 'failed'}`}
                            >
                              {!row.detected || !row.verified ? (
                                <ShieldAlert className="w-3.5 h-3.5" />
                              ) : !row.repaired ? (
                                <Activity className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              {!row.detected
                                ? 'Not detected'
                                : !row.verified
                                ? 'Verification failed'
                                : !row.repaired
                                ? 'Repair skipped'
                                : 'All checks passed'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8]">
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
        </div>

        {/* Cross-Layer Architecture Stage + Rules */}
        <div className="xl:col-span-5 space-y-3">
          <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] divide-y divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
          {/* Compact Isometric Architectural Visual Header */}
          <div className="relative h-44 bg-[#060E16] overflow-hidden">
            {!failedLayerImages[selectedLayer.id] ? (
              <img
                key={selectedLayer.id}
                src={selectedLayer.image}
                alt={selectedLayer.imageAlt}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedLayerImages((prev) => ({ ...prev, [selectedLayer.id]: true }))
                }
                className="w-full h-full object-cover object-center opacity-95 transition-opacity duration-200"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#08131E]">
                <Layers className="w-10 h-10 text-teal-400/40" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 px-3 py-2.5 bg-[#060E16]/85 border-t border-white/10 backdrop-blur-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-teal-500/20 border border-teal-400/35 flex items-center justify-center shrink-0">
                  <SelectedLayerIcon className="w-4 h-4 text-teal-300" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    {selectedLayer.title}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-teal-300">
                    {layerFindingCounts[selectedLayer.id] || 0} evidence hits mapped
                  </div>
                </div>
              </div>
              <button
                onClick={() => onNavigate('graph')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-300 hover:text-teal-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Topology
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
                Layer Coverage
              </h2>
            </div>

            <div className="flex flex-wrap gap-1 p-1 rounded-md bg-[#EBF2F5] dark:bg-[#08111A]">
              {LAYERS.map((layer) => {
                const LayerIcon = layer.icon;
                const isSelected = layer.id === activeLayer;
                return (
                  <button
                    key={layer.id}
                    onClick={() => setActiveLayer(layer.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#132333] text-teal-800 dark:text-teal-200 font-medium shadow-xs'
                        : 'text-[#486274] dark:text-[#89A4B8] hover:text-[#0B1722] dark:hover:text-[#EFF6F8]'
                    }`}
                  >
                    <LayerIcon className="w-3.5 h-3.5" />
                    {layer.title}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-xs text-[#486274] dark:text-[#89A4B8] leading-relaxed">
                {selectedLayer.detail}
              </p>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#5C7688] dark:text-[#7E99AD]">
                  <span>Layer Evidence Density</span>
                  <span className="tabular-nums">
                    {layerFindingCounts[selectedLayer.id] || 0} / {maxLayerHits} max
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EBF2F5] dark:bg-[#132333] overflow-hidden">
                  <div
                    className="h-full bg-teal-600 dark:bg-teal-400 transition-all duration-150"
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

          <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
            {ENFORCED_RULES.map((item) => {
              const RuleIcon = item.icon;
              return (
                <button
                  key={item.title}
                  onClick={() => onNavigate(item.target)}
                  className="group w-full px-3 py-2.5 text-left flex items-start justify-between gap-3 hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/55 transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <RuleIcon className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                        {item.title}
                      </div>
                      <p className="text-xs text-[#5C7688] dark:text-[#89A4B8] mt-0.5 leading-relaxed">
                        {item.rule}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#6A8396] group-hover:text-teal-600 dark:group-hover:text-teal-400 group-hover:translate-x-0.5 transition-all mt-0.5 shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
        <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
          <div className="px-3 py-2.5 border-b border-[#D3E0E6] dark:border-[#1D3244] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
                Recent Audit Events
              </h2>
            </div>
            <button
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All
            </button>
          </div>

          <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244] max-h-[300px] overflow-y-auto">
            {recentLogs.length === 0 ? (
              <div className="p-6 text-xs text-[#5C7688] text-center">No audit events recorded yet.</div>
            ) : (
              recentLogs.slice(0, 7).map((log) => (
                <div key={log.id} className="px-3 py-2.5 text-xs space-y-1 hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/40 transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                      {log.decision === 'blocked' ? (
                        <ShieldBan className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : log.decision === 'approved' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : log.decision === 'allowed' ? (
                        <Activity className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                      )}
                      {log.actionType}
                    </span>
                    <span
                      className={`decision-badge font-mono uppercase ${
                        log.decision === 'blocked'
                          ? 'decision-blocked'
                          : log.decision === 'allowed'
                          ? 'decision-allowed'
                          : log.decision === 'approved'
                          ? 'decision-approved'
                          : log.decision === 'rejected'
                          ? 'decision-rejected'
                          : 'decision-neutral'
                      }`}
                    >
                      {log.decision}
                    </span>
                  </div>
                  <p className="text-[#486274] dark:text-[#89A4B8] line-clamp-2 pl-5">{log.details}</p>
                  <div className="text-[11px] font-mono tabular-nums text-[#6A8396] dark:text-[#6B879B] pl-5">
                    {log.actor} · {new Date(log.createdAt).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        </div>
      </section>


    </div>
  );
};
