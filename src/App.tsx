import React, { useCallback, useEffect, useState } from 'react';
import {
  Sun,
  Moon,
  ArrowUpRight,
  FolderGit2,
  CheckSquare,
  ScrollText,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from './lib/api';
import { OverviewView } from './components/OverviewView';
import { RepositoriesView } from './components/RepositoriesView';
import { InvestigationsView } from './components/InvestigationsView';
import { AuthorizationGraphView } from './components/AuthorizationGraphView';
import { FindingsView } from './components/FindingsView';
import { RepairCenterView } from './components/RepairCenterView';
import { VerificationView } from './components/VerificationView';
import { AuditLogsView } from './components/AuditLogsView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import type {
  AuditLog,
  BenchmarkMetrics,
  Finding,
  Investigation,
  OverviewStats,
  RepairPlan,
  Repository,
  SIEHealthStatus,
  VerificationRun,
} from '../shared/types';

type NavKey =
  | 'overview'
  | 'repositories'
  | 'investigations'
  | 'graph'
  | 'findings'
  | 'repairs'
  | 'verification'
  | 'audit'
  | 'settings';

const PRIMARY_NAV: Array<{ key: NavKey; label: string }> = [
  { key: 'overview', label: 'Studio' },
  { key: 'investigations', label: 'Investigations' },
  { key: 'graph', label: 'Topology' },
  { key: 'findings', label: 'Findings' },
  { key: 'repairs', label: 'Repairs' },
];

const WORKBENCH_DOCK: Array<{
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { key: 'verification', label: 'Verification', icon: CheckSquare },
  { key: 'audit', label: 'Audit Ledger', icon: ScrollText },
  { key: 'settings', label: 'Diagnostics & Offline', icon: SlidersHorizontal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavKey>('overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [sie, setSie] = useState<SIEHealthStatus | null>(null);
  const [backendRuntime, setBackendRuntime] = useState<string>('Python 3.11 (ThreadingHTTPServer + sqlite3)');
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState('');
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [activeInvestigationId, setActiveInvestigationId] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [repairs, setRepairs] = useState<RepairPlan[]>([]);
  const [verifications, setVerifications] = useState<VerificationRun[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [latestBenchmark, setLatestBenchmark] = useState<BenchmarkMetrics | null>(null);

  const [loading, setLoading] = useState(true);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const refreshAll = useCallback(async () => {
    try {
      const [ov, repos, invs, fnds, reps, vers, logs] = await Promise.all([
        api.getOverview(),
        api.listRepositories(),
        api.listInvestigations(),
        api.listFindings(),
        api.listRepairs(),
        api.listVerifications(),
        api.listAuditLogs(),
      ]);

      setStats(ov.stats);
      setSie(ov.sie);
      if (ov.backendRuntime) setBackendRuntime(ov.backendRuntime);
      setGeminiConfigured(ov.geminiConfigured);
      setLatestBenchmark(ov.latestBenchmark);
      setRepositories(repos);
      setInvestigations(invs);
      setFindings(fnds);
      setRepairs(reps);
      setVerifications(vers);
      setAuditLogs(logs);

      setSelectedRepoId((prev) => prev || repos[0]?.id || '');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleQuickInvestigation = async (repoId: string) => {
    setSelectedRepoId(repoId);
    setActiveTab('investigations');
    const created = await api.startInvestigation(repoId);
    setActiveInvestigationId(created.investigation.id);
    await refreshAll();
  };

  const handleRunBenchmark = async () => {
    setRunningBenchmark(true);
    try {
      const res = await api.runBenchmarkSuite();
      setLatestBenchmark(res);
      await refreshAll();
    } finally {
      setRunningBenchmark(false);
    }
  };

  const pendingApprovalsCount = repairs.filter((r) => r.approval?.status === 'pending').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] dark:bg-[#060A10] text-slate-900 dark:text-slate-100 rastrea-horizon">
      {/* Editorial Top Masthead — Strict 3-Zone Single-Row Contract */}
      <header className="sticky top-0 z-30 border-b border-[#D8E2EC]/80 dark:border-[#1A2638]/90 bg-[#F6F8FA]/85 dark:bg-[#060A10]/85 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto h-16 px-6 lg:px-10 flex items-center justify-between gap-8">
          {/* Zone 1: Single Clean Brand Mark */}
          <button
            onClick={() => setActiveTab('overview')}
            className="w-[176px] h-[54px] -ml-2.5 flex items-center justify-center overflow-hidden bg-transparent cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-sm"
            title="RASTREA — Autonomous Authorization Intelligence"
          >
            {!logoError ? (
              <img
                src="/assets/aistudio/Rastrea_logo_321bd3b7.png"
                alt="RASTREA"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-[200px] max-w-none h-auto shrink-0 select-none dark:brightness-100 dark:contrast-100 dark:drop-shadow-none brightness-[0.82] contrast-125 drop-shadow-[0_0_1px_rgba(15,23,42,0.55)]"
              />
            ) : (
              <span className="font-display font-bold tracking-wider text-base text-teal-500 whitespace-nowrap shrink-0">
                RASTREA
              </span>
            )}
          </button>

          {/* Zone 2: 5 Primary Single-Line Text Links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {PRIMARY_NAV.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-teal-400 ${
                    isActive
                      ? 'text-slate-950 dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.key === 'findings' && findings.length > 0 && (
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] text-teal-600 dark:text-teal-400">
                      {findings.length}
                    </span>
                  )}
                  {item.key === 'repairs' && pendingApprovalsCount > 0 && (
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] text-amber-600 dark:text-amber-400">
                      {pendingApprovalsCount}
                    </span>
                  )}
                  <span
                    className={`absolute inset-x-0 -bottom-px h-[2px] transition-opacity duration-150 ${
                      isActive
                        ? 'opacity-100 bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400'
                        : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              onClick={() => setActiveTab('investigations')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 text-white shadow-sm shadow-teal-950/20 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Audit
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Secondary Atelier Workspace Dock (below header, handles secondary sections, mobile nav, offline & theme) */}
      <div className="border-b border-[#D8E2EC]/70 dark:border-[#1A2638]/70 bg-white/60 dark:bg-[#090F18]/70 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-2.5 flex flex-wrap items-center justify-between gap-4">
          {/* Mobile primary switcher + Desktop secondary studio tools */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <div className="flex md:hidden items-center gap-1 pr-2 mr-2 border-r border-[#D8E2EC] dark:border-[#1A2638]">
              {PRIMARY_NAV.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === item.key
                      ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {WORKBENCH_DOCK.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-teal-500/15 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1A2638] bg-white dark:bg-[#0B111B] hover:border-teal-500/50 text-slate-700 dark:text-slate-300 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-teal-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Editorial Workspace Stage */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 lg:px-10 py-8 lg:py-10">
        {loading ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-10 w-96 bg-slate-200 dark:bg-[#101827] rounded-md" />
            <div className="h-[360px] bg-slate-200 dark:bg-[#101827] rounded-xl" />
          </div>
        ) : (
          <div key={activeTab} className="rastrea-settle">
            {activeTab === 'overview' && (
              <OverviewView
                stats={stats}
                sie={sie}
                backendRuntime={backendRuntime}
                geminiConfigured={geminiConfigured}
                recentLogs={auditLogs}
                latestBenchmark={latestBenchmark}
                repositories={repositories}
                findings={findings}
                runningBenchmark={runningBenchmark}
                onRunBenchmark={handleRunBenchmark}
                onNavigate={(t) => setActiveTab(t as NavKey)}
                onStartQuickInvestigation={handleQuickInvestigation}
              />
            )}
            {activeTab === 'repositories' && (
              <RepositoriesView
                repositories={repositories}
                selectedRepoId={selectedRepoId}
                onSelectRepo={setSelectedRepoId}
                onRefreshRepos={refreshAll}
                onStartInvestigation={handleQuickInvestigation}
              />
            )}
            {activeTab === 'investigations' && (
              <InvestigationsView
                repositories={repositories}
                selectedRepoId={selectedRepoId}
                onSelectRepo={setSelectedRepoId}
                investigations={investigations}
                activeInvestigationId={activeInvestigationId}
                onSelectInvestigation={setActiveInvestigationId}
                onInvestigationCreated={refreshAll}
                onNavigate={(t) => setActiveTab(t as NavKey)}
              />
            )}
            {activeTab === 'graph' && (
              <AuthorizationGraphView
                repositories={repositories}
                selectedRepoId={selectedRepoId}
                onSelectRepo={setSelectedRepoId}
              />
            )}
            {activeTab === 'findings' && (
              <FindingsView
                findings={findings}
                repositories={repositories}
                onRefresh={refreshAll}
                onNavigate={(t) => setActiveTab(t as NavKey)}
              />
            )}
            {activeTab === 'repairs' && (
              <RepairCenterView
                repairs={repairs}
                repositories={repositories}
                onRefresh={refreshAll}
                onNavigate={(t) => setActiveTab(t as NavKey)}
              />
            )}
            {activeTab === 'verification' && (
              <VerificationView
                verifications={verifications}
                repositories={repositories}
                onRefresh={refreshAll}
              />
            )}
            {activeTab === 'audit' && (
              <AuditLogsView logs={auditLogs} onRefresh={refreshAll} />
            )}
            {activeTab === 'settings' && (
              <SettingsView
                theme={theme}
                onToggleTheme={toggleTheme}
                sie={sie}
                backendRuntime={backendRuntime}
                geminiConfigured={geminiConfigured}
                onRefresh={refreshAll}
              />
            )}
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#D8E2EC]/70 dark:border-[#1A2638]/70 mt-12">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-semibold text-slate-800 dark:text-slate-200">
              RASTREA
            </span>
            <span aria-hidden="true">·</span>
            <span>Cross-Layer Authorization Intelligence</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{backendRuntime}</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              onClick={() => setActiveTab('graph')}
              className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
            >
              Topology
            </button>
            <button
              onClick={() => setActiveTab('audit')}
              className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
            >
              Audit Ledger
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className="hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer"
            >
              Offline &amp; Runtime
            </button>
          </div>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
