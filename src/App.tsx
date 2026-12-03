import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderGit2,
  Bot,
  Share2,
  ShieldAlert,
  Wrench,
  CheckSquare,
  ScrollText,
  Settings,
  Sun,
  Moon,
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

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { key: 'investigations', label: 'Investigations', icon: Bot },
  { key: 'graph', label: 'Authorization Graph', icon: Share2 },
  { key: 'findings', label: 'Findings', icon: ShieldAlert },
  { key: 'repairs', label: 'Repair Center', icon: Wrench },
  { key: 'verification', label: 'Verification', icon: CheckSquare },
  { key: 'audit', label: 'Audit Logs', icon: ScrollText },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavKey>('overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [sie, setSie] = useState<SIEHealthStatus | null>(null);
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

  const activeNavLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label || 'Overview';
  const pendingApprovalsCount = repairs.filter((r) => r.approval?.status === 'pending').length;

  return (
    <div className="min-h-screen flex bg-[#F4F7F9] dark:bg-[#080D14] text-slate-900 dark:text-slate-100">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-[#DCE4EC] dark:border-[#1B2638] bg-white dark:bg-[#0B111A] flex flex-col justify-between sticky top-0 h-screen">
        <div>
          {/* RASTREA Transparent Logo Lockup */}
          <div className="h-16 px-4 border-b border-[#DCE4EC] dark:border-[#1B2638] flex items-center">
            <button
              onClick={() => setActiveTab('overview')}
              className="w-[196px] h-[58px] flex items-center justify-center overflow-hidden bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-sm"
              title="RASTREA — Autonomous Authorization Intelligence"
            >
              {!logoError ? (
                <img
                  src="/assets/aistudio/Rastrea_logo_321bd3b7.png"
                  alt="RASTREA — Autonomous Authorization Intelligence"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-[129%] max-w-none h-auto object-contain select-none dark:brightness-100 dark:contrast-100 dark:drop-shadow-none brightness-[0.82] contrast-125 drop-shadow-[0_0_1px_rgba(15,23,42,0.6)]"
                />
              ) : (
                <span className="font-display font-bold tracking-wider text-base text-teal-400">
                  RASTREA
                </span>
              )}
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setActiveTab(item.key)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border border-teal-500/25'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#121B28] hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-500 dark:text-teal-400' : ''}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.key === 'repairs' && pendingApprovalsCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-amber-600 dark:text-amber-400">
                      {pendingApprovalsCount}
                    </span>
                  )}
                  {item.key === 'findings' && findings.length > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {findings.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#DCE4EC] dark:border-[#1B2638] text-xs space-y-1.5">
          <div className="font-display font-medium text-slate-800 dark:text-slate-200">
            Principal Security Reviewer
          </div>
          <div className="text-[11px] font-mono text-slate-500 truncate">
            security-lead@rastrea.local
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 px-6 border-b border-[#DCE4EC] dark:border-[#1B2638] bg-white dark:bg-[#0B111A] flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
            <span className="font-display font-semibold tracking-wide text-teal-700 dark:text-teal-400">
              RASTREA
            </span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-md border border-[#DCE4EC] dark:border-[#1B2638] hover:bg-slate-100 dark:hover:bg-[#121B28] text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setActiveTab('investigations')}
              className="px-4 py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Investigation
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-8 w-64 bg-slate-200 dark:bg-[#121B28] rounded" />
              <div className="grid grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 bg-slate-200 dark:bg-[#121B28] rounded-lg" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  stats={stats}
                  sie={sie}
                  geminiConfigured={geminiConfigured}
                  recentLogs={auditLogs}
                  latestBenchmark={latestBenchmark}
                  repositories={repositories}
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
                  geminiConfigured={geminiConfigured}
                  onRefresh={refreshAll}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
