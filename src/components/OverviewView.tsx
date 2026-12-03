import React from 'react';
import { Play, ShieldAlert, CheckCircle2, Ban, ArrowRight } from 'lucide-react';
import type {
  AuditLog,
  BenchmarkMetrics,
  OverviewStats,
  Repository,
  SIEHealthStatus,
} from '../../shared/types';

interface OverviewViewProps {
  stats: OverviewStats | null;
  sie: SIEHealthStatus | null;
  geminiConfigured: boolean;
  recentLogs: AuditLog[];
  latestBenchmark: BenchmarkMetrics | null;
  repositories: Repository[];
  runningBenchmark: boolean;
  onRunBenchmark: () => void;
  onNavigate: (tab: string) => void;
  onStartQuickInvestigation: (repoId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  sie,
  geminiConfigured,
  recentLogs,
  latestBenchmark,
  repositories,
  runningBenchmark,
  onRunBenchmark,
  onNavigate,
  onStartQuickInvestigation,
}) => {
  const kpis = [
    { label: 'Connected Repositories', value: stats?.connectedRepositories ?? 0 },
    { label: 'Indexed Source Lines', value: (stats?.indexedSourceLines ?? 0).toLocaleString() },
    { label: 'Confirmed Findings', value: stats?.confirmedFindings ?? 0, tone: 'text-red-600 dark:text-red-400' },
    { label: 'Unverified Hypotheses', value: stats?.unverifiedHypotheses ?? 0, tone: 'text-amber-600 dark:text-amber-400' },
    { label: 'Approved Repairs', value: stats?.approvedRepairs ?? 0 },
    {
      label: 'Verification Pass Rate',
      value: `${stats?.successfulVerificationRate ?? 0}%`,
      tone: 'text-emerald-600 dark:text-emerald-400',
    },
    { label: 'Active Investigations', value: stats?.activeInvestigations ?? 0 },
    { label: 'Unsafe Actions Blocked', value: stats?.unsafeActionsBlocked ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Cross-Layer Authorization Intelligence
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Audits consistency across frontend UI guards, backend endpoints, middleware, role registries, and PostgreSQL row-level security policies.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onRunBenchmark}
            disabled={runningBenchmark}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningBenchmark ? 'Running Suite...' : 'Run 3-Fixture Benchmark'}
          </button>
          <button
            onClick={() => onNavigate('investigations')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Investigation
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div
              className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                kpi.tone || 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Engine Status Strip (unboxed clean metadata) */}
      <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-900 dark:text-slate-100">Inference & Retrieval Runtime</span>
            <span aria-hidden="true">·</span>
            <span>
              Superlinked SIE:{' '}
              <strong className={sie?.mode === 'live_sie' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {sie?.mode === 'live_sie'
                  ? `Live (${sie.encodeModel} + ${sie.scoreModel})`
                  : 'Local Fallback Adapter'}
              </strong>
            </span>
            {sie?.vectorStats && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Vectors: {sie.vectorStats.liveSieVectors} live / {sie.vectorStats.fallbackVectors} fallback
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Agent Orchestrator:{' '}
              <strong className={geminiConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}>
                {geminiConfigured ? 'Gemini 4 Hydrogen (Tool Calling)' : 'Deterministic Pipeline'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Endpoint: {sie?.baseUrl || 'https://api.superlinked.com'}
            </span>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            className="text-teal-700 dark:text-teal-400 hover:underline font-medium whitespace-nowrap cursor-pointer"
          >
            Inspect Diagnostics
          </button>
        </div>
        {sie && !sie.reachable && sie.lastError && (
          <div className="pt-2 border-t border-[#DCE4EC] dark:border-[#1B2638] text-[11px] font-mono text-amber-600 dark:text-amber-400 break-words">
            SIE Diagnostic: {sie.lastError}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Competition Executable Scenarios */}
        <div className="xl:col-span-7 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg">
          <div className="px-5 py-4 border-b border-[#DCE4EC] dark:border-[#1B2638] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connected Repositories & Demonstration Scenarios
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Launch an autonomous multi-step investigation on any indexed repository.
              </p>
            </div>
            <button
              onClick={() => onNavigate('repositories')}
              className="text-xs text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Manage Repositories
            </button>
          </div>
          <div className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638]">
            {repositories.map((repo) => (
              <div key={repo.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {repo.name}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                    <span>{repo.isSyntheticFixture ? 'Synthetic Fixture' : repo.sourceType.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.totalFiles} files</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.relevantLines} LOC</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.sieIndexedCount} SIE vectors</span>
                  </div>
                </div>
                <button
                  onClick={() => onStartQuickInvestigation(repo.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Investigate
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Audit & Agent Activity */}
        <div className="xl:col-span-5 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg">
          <div className="px-5 py-4 border-b border-[#DCE4EC] dark:border-[#1B2638] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Auditable Activity
            </h2>
            <button
              onClick={() => onNavigate('audit')}
              className="text-xs text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              View Full Ledger
            </button>
          </div>
          <div className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638] max-h-[380px] overflow-y-auto">
            {recentLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                No audit events recorded yet.
              </div>
            ) : (
              recentLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {log.actionType}
                    </span>
                    <span
                      className={`font-mono uppercase text-[11px] ${
                        log.decision === 'blocked'
                          ? 'text-red-600 dark:text-red-400'
                          : log.decision === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : log.decision === 'rejected'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {log.decision}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{log.details}</p>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {log.actor} · {new Date(log.createdAt).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Latest Benchmark Evaluation Results */}
      <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg">
        <div className="px-5 py-4 border-b border-[#DCE4EC] dark:border-[#1B2638] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Evaluation Benchmark Metrics
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Measured end-to-end across labeled executable fixtures with real isolated patch verification.
            </p>
          </div>
          {latestBenchmark && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Last Run: {new Date(latestBenchmark.runAt).toLocaleString()}
            </span>
          )}
        </div>

        {!latestBenchmark ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No benchmark run executed yet. Run the 3-fixture suite to measure precision, recall, evidence accuracy, and verified repair rates.
            </p>
            <button
              onClick={onRunBenchmark}
              disabled={runningBenchmark}
              className="px-4 py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
            >
              {runningBenchmark ? 'Executing Suite...' : 'Execute Benchmark Suite'}
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
              <div>
                <div className="text-[11px] text-slate-500">Precision</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {(latestBenchmark.precision * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Recall</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {(latestBenchmark.recall * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">False Positives</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {(latestBenchmark.falsePositiveRate * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Evidence Acc.</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {(latestBenchmark.evidenceAccuracy * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Repair Rate</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {(latestBenchmark.repairSuccessRate * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Test Pass Rate</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {(latestBenchmark.regressionTestPassRate * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Avg Duration</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latestBenchmark.avgInvestigationMs}ms
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Unsafe Blocked</div>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latestBenchmark.unsafeActionsBlocked}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 border-b border-[#DCE4EC] dark:border-[#1B2638]">
                    <th className="py-2 pr-4 font-medium">Fixture Scenario</th>
                    <th className="py-2 px-3 font-medium">Expected Class</th>
                    <th className="py-2 px-3 font-medium">Detected</th>
                    <th className="py-2 px-3 font-medium">Evidence</th>
                    <th className="py-2 px-3 font-medium">Repaired</th>
                    <th className="py-2 px-3 font-medium">Verified</th>
                    <th className="py-2 pl-3 font-medium text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638]">
                  {latestBenchmark.details.map((row) => (
                    <tr key={row.fixtureName}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {row.fixtureName}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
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
                        {row.evidenceMatched ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Matched</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">Missed</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.repaired ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Applied</span>
                        ) : (
                          <span className="text-slate-500">Skipped</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.verified ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">Verified</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                            <Ban className="w-3.5 h-3.5" /> Failed
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-500">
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
  );
};
