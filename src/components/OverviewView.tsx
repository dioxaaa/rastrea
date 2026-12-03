import React, { useMemo, useState } from 'react';
import {
  Play,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
  Ban,
  Layers,
} from 'lucide-react';
import layerArchitectureImg from '../assets/images/rastrea_layer_architecture_1796323930728.jpg';
import vaultGeometryImg from '../assets/images/rastrea_vault_geometry_1796323931656.jpg';
import type {
  AuditLog,
  BenchmarkMetrics,
  Finding,
  OverviewStats,
  Repository,
  SIEHealthStatus,
} from '../../shared/types';

interface OverviewViewProps {
  stats: OverviewStats | null;
  sie: SIEHealthStatus | null;
  backendRuntime?: string;
  geminiConfigured: boolean;
  recentLogs: AuditLog[];
  latestBenchmark: BenchmarkMetrics | null;
  repositories: Repository[];
  findings: Finding[];
  runningBenchmark: boolean;
  onRunBenchmark: () => void;
  onNavigate: (tab: string) => void;
  onStartQuickInvestigation: (repoId: string) => void;
}

const STRATA = [
  {
    id: 'frontend',
    index: '01',
    title: 'Client Guards',
    summary: 'Extracts React route guards, disabled controls, and UI role checks.',
  },
  {
    id: 'backend',
    index: '02',
    title: 'Backend Routes',
    summary: 'Maps Express, FastAPI, and REST handlers to required permission assertions.',
  },
  {
    id: 'auth_service',
    index: '03',
    title: 'Middleware & Roles',
    summary: 'Reconciles requireRole matrices and token claims across shared services.',
  },
  {
    id: 'database',
    index: '04',
    title: 'Database RLS',
    summary: 'Verifies PostgreSQL CREATE POLICY clauses match API mutation paths.',
  },
  {
    id: 'test',
    index: '05',
    title: 'Isolated Regression',
    summary: 'Executes real node --test suites inside sandboxed workspace copies.',
  },
] as const;

const INVARIANTS = [
  {
    code: '01. UI-to-API Parity',
    rule: 'Every privileged UI control must resolve to an identically guarded server route.',
    category: 'missing_backend_authorization',
  },
  {
    code: '02. Row-Level Alignment',
    rule: 'PostgreSQL SELECT/UPDATE/DELETE policies cannot permit roles blocked at the API tier.',
    category: 'conflicting_database_policies',
  },
  {
    code: '03. Role Vocabulary Sync',
    rule: 'Role enums and middleware claim checks must share consistent canonical identifiers.',
    category: 'privilege_escalation',
  },
  {
    code: '04. Sandbox Verification',
    rule: 'Approved patches execute against isolated repository copies before review sign-off.',
    category: 'verification',
  },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  sie,
  backendRuntime,
  geminiConfigured,
  recentLogs,
  latestBenchmark,
  repositories,
  findings,
  runningBenchmark,
  onRunBenchmark,
  onNavigate,
  onStartQuickInvestigation,
}) => {
  const [activeStratum, setActiveStratum] = useState<(typeof STRATA)[number]['id']>('backend');
  const [archImgFailed, setArchImgFailed] = useState(false);
  const [vaultImgFailed, setVaultImgFailed] = useState(false);

  const selectedStratum = STRATA.find((s) => s.id === activeStratum) || STRATA[0];

  const stratumFindingCounts = useMemo(() => {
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

  return (
    <div className="space-y-16">
      {/* 1. Asymmetric Editorial Split Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        {/* Left Narrative & Live Numerals (No boxed KPI grid) */}
        <div className="lg:col-span-7 flex flex-col justify-between py-2 space-y-8">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
              <span className="text-teal-700 dark:text-teal-400 font-medium">Cross-Layer AST</span>
              <span aria-hidden="true">·</span>
              <span>Superlinked SIE</span>
              <span aria-hidden="true">·</span>
              <span>Isolated Patch Sandbox</span>
            </div>

            <h1
              className="font-display font-semibold text-slate-950 dark:text-white tracking-tight leading-[1.06] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.4rem)', textWrap: 'balance' }}
            >
              Trace authorization drift before it reaches production.
            </h1>

            <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
              RASTREA maps UI gates, backend endpoints, role registries, and PostgreSQL row-level security into a single verifiable relationship graph—exposing silent privilege gaps with evidence and sandboxed patches.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={onRunBenchmark}
                disabled={runningBenchmark}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-md bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 disabled:opacity-50 text-white shadow-sm shadow-teal-950/20 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {runningBenchmark ? 'Executing 3-Fixture Suite...' : 'Run 3-Fixture Benchmark'}
              </button>
              <button
                onClick={() => onNavigate('graph')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white/80 dark:bg-[#0B111B]/80 hover:border-teal-500/60 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Inspect Topology
                <ArrowUpRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              </button>
            </div>
          </div>

          {/* Unboxed Architectural Figures Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6 border-t border-[#D8E2EC] dark:border-[#1A2638]">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Repositories</div>
              <div className="mt-1.5 text-2xl lg:text-3xl font-display font-semibold tabular-nums text-slate-950 dark:text-white">
                {stats?.connectedRepositories ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                {(stats?.indexedSourceLines ?? 0).toLocaleString()} LOC mapped
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Confirmed Drifts</div>
              <div className="mt-1.5 text-2xl lg:text-3xl font-display font-semibold tabular-nums text-red-600 dark:text-red-400">
                {stats?.confirmedFindings ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {stats?.unverifiedHypotheses ?? 0} hypotheses
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Verification Rate</div>
              <div className="mt-1.5 text-2xl lg:text-3xl font-display font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats?.successfulVerificationRate ?? 0}%
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                {stats?.approvedRepairs ?? 0} patches approved
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Guard Enforcement</div>
              <div className="mt-1.5 text-2xl lg:text-3xl font-display font-semibold tabular-nums text-slate-950 dark:text-white">
                {stats?.unsafeActionsBlocked ?? 0}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                unsafe actions blocked
              </div>
            </div>
          </div>
        </div>

        {/* Right Bespoke 5-Layer Architectural Stage */}
        <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-[#D8E2EC] dark:border-[#1E2B3E] bg-[#070C13] min-h-[380px] flex flex-col justify-end">
          {!archImgFailed ? (
            <img
              src={layerArchitectureImg}
              alt="Five translucent obsidian layers representing UI, backend, middleware, database RLS, and regression test verification"
              referrerPolicy="no-referrer"
              onError={() => setArchImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#07111A] via-[#0A1926] to-[#060A10] flex items-center justify-center">
              <Layers className="w-16 h-16 text-teal-500/30" />
            </div>
          )}

          {/* Measured Dark Contrast Scrim */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#05080D] via-[#05080D]/60 to-transparent" />

          {/* Interactive Stratum Inspector Overlaid Cleanly */}
          <div className="relative z-10 p-5 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {STRATA.map((s) => {
                const isSelected = s.id === activeStratum;
                return (
                  <button
                    key={s.id}
                    onClick={() => setActiveStratum(s.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-teal-500 text-slate-950 font-semibold'
                        : 'bg-black/55 text-slate-300 hover:bg-black/75 border border-white/10'
                    }`}
                  >
                    {s.index}. {s.title}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-white/12 flex items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-mono text-teal-300">
                  {selectedStratum.index}. {selectedStratum.title} ·{' '}
                  <span className="tabular-nums">{stratumFindingCounts[selectedStratum.id] || 0}</span> evidence hits
                </div>
                <p className="text-xs text-slate-200 leading-relaxed max-w-sm">
                  {selectedStratum.summary}
                </p>
              </div>
              <button
                onClick={() => onNavigate('findings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-300 hover:text-teal-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Inspect
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Engine Runtime Signature Ribbon (Clean unboxed hairline strip) */}
      <section className="py-4 px-5 rounded-lg border border-[#D8E2EC] dark:border-[#1A2638] bg-white/75 dark:bg-[#0B111B]/80 backdrop-blur-sm flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
          <span className="font-display font-semibold text-slate-900 dark:text-white">
            Runtime Architecture
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-teal-700 dark:text-teal-300">
            {backendRuntime || 'Python 3.11 + sqlite3'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Superlinked SIE:{' '}
            <strong
              className={
                sie?.mode === 'live_sie'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {sie?.mode === 'live_sie'
                ? `Live (${sie.encodeModel} + ${sie.scoreModel})`
                : 'Local Deterministic Vectors'}
            </strong>
          </span>
          {sie?.vectorStats && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {sie.vectorStats.liveSieVectors} live / {sie.vectorStats.fallbackVectors} fallback vectors
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            Orchestrator:{' '}
            <strong
              className={
                geminiConfigured
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-700 dark:text-slate-300'
              }
            >
              {geminiConfigured ? 'Gemini 4 Hydrogen' : 'Deterministic Pipeline'}
            </strong>
          </span>
        </div>

        <button
          onClick={() => onNavigate('settings')}
          className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Configure Offline &amp; Diagnostics
        </button>
      </section>

      {/* 3. Architectural Invariants + Executable Repository Dossiers */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start pt-2">
        {/* Left: Vault Optical Plate + Invariant Rules */}
        <div className="lg:col-span-5 space-y-6">
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#D8E2EC] dark:border-[#1E2B3E] bg-[#070C13]">
            {!vaultImgFailed ? (
              <img
                src={vaultGeometryImg}
                alt="Concentric machined titanium and frosted quartz optical aperture layers"
                referrerPolicy="no-referrer"
                onError={() => setVaultImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#08121B] to-[#05080D]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#05080D]/90 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs text-slate-200">
              <span className="font-display font-medium">Deterministic Guard Verification</span>
              <span className="font-mono text-[11px] text-teal-300">Zero Live Mutations</span>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              Enforced Cross-Layer Invariants
            </h2>
            <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638] border-y border-[#D8E2EC] dark:border-[#1A2638]">
              {INVARIANTS.map((inv) => (
                <button
                  key={inv.code}
                  onClick={() =>
                    onNavigate(inv.category === 'verification' ? 'verification' : 'findings')
                  }
                  className="w-full py-3.5 text-left group flex items-start justify-between gap-4 hover:bg-slate-100/60 dark:hover:bg-white/[0.02] px-2 -mx-2 rounded transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                      {inv.code}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {inv.rule}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-500 mt-0.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Repository Dossiers (Editorial List, No Card Clones) */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-end justify-between gap-4 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                Indexed Repository Dossiers
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Launch autonomous multi-step investigations or inspect cross-layer relationship graphs on any registered workspace.
              </p>
            </div>
            <button
              onClick={() => onNavigate('repositories')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connect Repository
            </button>
          </div>

          <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
            {repositories.map((repo, idx) => (
              <div
                key={repo.id}
                className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs text-teal-600 dark:text-teal-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {repo.name}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 pl-7">
                    {repo.description}
                  </p>
                  <div className="pl-7 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{repo.isSyntheticFixture ? 'Executable Fixture' : repo.sourceType.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.totalFiles} files</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.relevantLines} LOC</span>
                    <span aria-hidden="true">·</span>
                    <span>{repo.sieIndexedCount} SIE vectors</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                  <button
                    onClick={() => onStartQuickInvestigation(repo.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white dark:bg-[#0B111B] hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Investigate
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Claim-to-Proof Benchmark & Immutable Ledger Split */}
      <section className="border-t border-[#D8E2EC] dark:border-[#1A2638] pt-10 grid grid-cols-1 xl:grid-cols-12 gap-10">
        {/* Empirical Benchmark Suite */}
        <div className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                Empirical Benchmark Suite
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Measured end-to-end across labeled executable repositories with real isolated test execution.
              </p>
            </div>
            {latestBenchmark && (
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Measured {new Date(latestBenchmark.runAt).toLocaleString()}
              </span>
            )}
          </div>

          {!latestBenchmark ? (
            <div className="py-10 px-6 rounded-xl border border-dashed border-[#D8E2EC] dark:border-[#1E2B3E] text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No benchmark suite executed yet. Run the 3-fixture suite to measure precision, recall, and verified patch rates.
              </p>
              <button
                onClick={onRunBenchmark}
                disabled={runningBenchmark}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
              >
                {runningBenchmark ? 'Executing Suite...' : 'Execute Benchmark Suite'}
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-4 py-4 border-y border-[#D8E2EC] dark:border-[#1A2638]">
                <div>
                  <div className="text-[11px] text-slate-500">Precision</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {(latestBenchmark.precision * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Recall</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {(latestBenchmark.recall * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Evidence</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {(latestBenchmark.evidenceAccuracy * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Repaired</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {(latestBenchmark.repairSuccessRate * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Tests Pass</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {(latestBenchmark.regressionTestPassRate * 100).toFixed(0)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Duration</div>
                  <div className="text-xl font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {latestBenchmark.avgInvestigationMs}ms
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400 border-b border-[#D8E2EC] dark:border-[#1A2638]">
                      <th className="py-2 pr-4 font-medium">Fixture Scenario</th>
                      <th className="py-2 px-3 font-medium">Expected Class</th>
                      <th className="py-2 px-3 font-medium">Detected</th>
                      <th className="py-2 px-3 font-medium">Repaired</th>
                      <th className="py-2 px-3 font-medium">Verified</th>
                      <th className="py-2 pl-3 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
                    {latestBenchmark.details.map((row) => (
                      <tr key={row.fixtureName}>
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                          {row.fixtureName}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">
                          {row.expectedCategory}
                        </td>
                        <td className="py-3 px-3">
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
                        <td className="py-3 px-3">
                          {row.repaired ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Applied</span>
                          ) : (
                            <span className="text-slate-500">Skipped</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {row.verified ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">Verified</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                              <Ban className="w-3.5 h-3.5" /> Failed
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-500">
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

        {/* Auditable Ledger Stream */}
        <div className="xl:col-span-5 space-y-5">
          <div className="flex items-end justify-between gap-4 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                Immutable Decision Ledger
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Recent safety guard enforcement, indexing snapshots, and approvals.
              </p>
            </div>
            <button
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full Ledger
            </button>
          </div>

          <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638] max-h-[340px] overflow-y-auto pr-1">
            {recentLogs.length === 0 ? (
              <div className="py-6 text-xs text-slate-500">No audit events recorded yet.</div>
            ) : (
              recentLogs.slice(0, 8).map((log) => (
                <div key={log.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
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
                          : 'text-slate-500'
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
      </section>
    </div>
  );
};
