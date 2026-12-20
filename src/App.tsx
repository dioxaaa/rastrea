import React, { useCallback, useEffect, useState } from 'react';
import {
  Sun,
  Moon,
  LayoutDashboard,
  FolderGit2,
  SearchCode,
  Network,
  ShieldAlert,
  Wrench,
  Terminal,
  ScrollText,
  SlidersHorizontal,
  Play,
  Menu,
  X,
  AlertCircle,
  Keyboard,
} from 'lucide-react';
import { api } from './lib/api';
import { HomeView } from './components/HomeView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GlobalHeaderSearch, type GlobalSearchSelection } from './components/GlobalHeaderSearch';
import { HowItWorksModal } from './components/HowItWorksModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import type {
  AuditLog,
  BenchmarkMetrics,
  Finding,
  FindingsTrendPoint,
  Investigation,
  OverviewStats,
  RepairPlan,
  Repository,
  SIEHealthStatus,
  VerificationRun,
} from '../shared/types';

const OverviewView = React.lazy(() =>
  import('./components/OverviewView').then((module) => ({ default: module.OverviewView })),
);
const RepositoriesView = React.lazy(() =>
  import('./components/RepositoriesView').then((module) => ({ default: module.RepositoriesView })),
);
const InvestigationsView = React.lazy(() =>
  import('./components/InvestigationsView').then((module) => ({ default: module.InvestigationsView })),
);
const AuthorizationGraphView = React.lazy(() =>
  import('./components/AuthorizationGraphView').then((module) => ({ default: module.AuthorizationGraphView })),
);
const FindingsView = React.lazy(() =>
  import('./components/FindingsView').then((module) => ({ default: module.FindingsView })),
);
const RepairCenterView = React.lazy(() =>
  import('./components/RepairCenterView').then((module) => ({ default: module.RepairCenterView })),
);
const VerificationView = React.lazy(() =>
  import('./components/VerificationView').then((module) => ({ default: module.VerificationView })),
);
const AuditLogsView = React.lazy(() =>
  import('./components/AuditLogsView').then((module) => ({ default: module.AuditLogsView })),
);
const SettingsView = React.lazy(() =>
  import('./components/SettingsView').then((module) => ({ default: module.SettingsView })),
);

type NavKey =
  | 'home'
  | 'overview'
  | 'repositories'
  | 'investigations'
  | 'graph'
  | 'findings'
  | 'repairs'
  | 'verification'
  | 'audit'
  | 'settings';

interface NavGroup {
  label: string;
  items: Array<{
    key: NavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { key: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'repositories', label: 'Repositories', icon: FolderGit2 },
      { key: 'investigations', label: 'Investigations', icon: SearchCode },
    ],
  },
  {
    label: 'Analysis',
    items: [
      { key: 'graph', label: 'Topology', icon: Network },
      { key: 'findings', label: 'Findings', icon: ShieldAlert },
      { key: 'repairs', label: 'Repairs', icon: Wrench },
      { key: 'verification', label: 'Verification', icon: Terminal },
    ],
  },
  {
    label: 'Governance',
    items: [
      { key: 'audit', label: 'Audit Logs', icon: ScrollText },
      { key: 'settings', label: 'Settings', icon: SlidersHorizontal },
    ],
  },
];

const SECTION_LABELS: Record<NavKey, string> = {
  home: 'Overview',
  overview: 'Dashboard',
  repositories: 'Repositories',
  investigations: 'Investigations',
  graph: 'Authorization Topology',
  findings: 'Findings',
  repairs: 'Repairs & Approvals',
  verification: 'Verification',
  audit: 'Audit Logs',
  settings: 'Settings',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavKey>(() =>
    window.location.pathname === '/dashboard' ? 'overview' : 'home',
  );
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [findingsTrend, setFindingsTrend] = useState<FindingsTrendPoint[]>([]);
  const [sie, setSie] = useState<SIEHealthStatus | null>(null);
  const [backendRuntime, setBackendRuntime] = useState<string>('Python 3.11 (ThreadingHTTPServer + sqlite3)');
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState('');
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [activeInvestigationId, setActiveInvestigationId] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [repairs, setRepairs] = useState<RepairPlan[]>([]);
  const [verifications, setVerifications] = useState<VerificationRun[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [latestBenchmark, setLatestBenchmark] = useState<BenchmarkMetrics | null>(null);

  const [loading, setLoading] = useState(true);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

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

      setStats(ov?.stats ?? null);
      setFindingsTrend(Array.isArray(ov?.findingsTrend) ? ov.findingsTrend : []);
      setSie(ov?.sie ?? null);
      if (ov?.backendRuntime) setBackendRuntime(ov.backendRuntime);
      setLatestBenchmark(ov?.latestBenchmark ?? null);
      const safeRepos = Array.isArray(repos) ? repos : [];
      setRepositories(safeRepos);
      setInvestigations(Array.isArray(invs) ? invs : []);
      setFindings(Array.isArray(fnds) ? fnds : []);
      setRepairs(Array.isArray(reps) ? reps : []);
      setVerifications(Array.isArray(vers) ? vers : []);
      setAuditLogs(Array.isArray(logs) ? logs : []);

      setSelectedRepoId((prev) => prev || safeRepos[0]?.id || '');
    } catch (err) {
      console.error('Failed to refresh workspace data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const syncRoute = () => {
      setActiveTab(window.location.pathname === '/dashboard' ? 'overview' : 'home');
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const handleQuickInvestigation = async (repoId: string) => {
    if (!repoId) return;
    setActionError(null);
    setSelectedRepoId(repoId);
    setActiveTab('investigations');
    setMobileMenuOpen(false);
    try {
      const created = await api.startInvestigation(repoId);
      if (created?.investigation?.id) {
        setActiveInvestigationId(created.investigation.id);
      }
      await refreshAll();
    } catch (err) {
      console.error('Failed to start investigation:', err);
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunBenchmark = async () => {
    setRunningBenchmark(true);
    setActionError(null);
    try {
      const res = await api.runBenchmarkSuite();
      if (res) setLatestBenchmark(res);
      await refreshAll();
    } catch (err) {
      console.error('Failed to run benchmark:', err);
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningBenchmark(false);
    }
  };

  const navigateTo = useCallback((tab: NavKey) => {
    const nextPath = tab === 'home' ? '/' : '/dashboard';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        setShortcutsOpen(false);
        setHelpOpen(false);
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen(false);
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === '!') {
        e.preventDefault();
        setShortcutsOpen(false);
        setHelpOpen((prev) => !prev);
        return;
      }

      if (shortcutsOpen || helpOpen) return;

      switch (e.key.toLowerCase()) {
        case 'o':
          e.preventDefault();
          navigateTo('overview');
          break;
        case 'h':
          e.preventDefault();
          navigateTo('home');
          break;
        case 'r':
          e.preventDefault();
          navigateTo('repositories');
          break;
        case 'i':
        case 'n':
          e.preventDefault();
          navigateTo('investigations');
          break;
        case 'g':
          e.preventDefault();
          navigateTo('graph');
          break;
        case 'f':
          e.preventDefault();
          navigateTo('findings');
          break;
        case 'p':
          e.preventDefault();
          navigateTo('repairs');
          break;
        case 'v':
          e.preventDefault();
          navigateTo('verification');
          break;
        case 'a':
          e.preventDefault();
          navigateTo('audit');
          break;
        case 's':
          e.preventDefault();
          navigateTo('settings');
          break;
        case 't':
          e.preventDefault();
          toggleTheme();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsOpen, helpOpen, navigateTo, toggleTheme]);

  const handleShortcutAction = (actionId: string) => {
    setShortcutsOpen(false);
    if (actionId === 'action:search') {
      setSearchFocusSignal((n) => n + 1);
    } else if (actionId === 'action:theme') {
      toggleTheme();
    } else if (actionId === 'action:help') {
      setHelpOpen(true);
    } else if (actionId === 'action:shortcuts') {
      setShortcutsOpen(true);
    } else if (actionId.startsWith('nav:')) {
      navigateTo(actionId.slice(4) as NavKey);
    }
  };

  const handleGlobalSearchSelect = (selection: GlobalSearchSelection) => {
    if (selection.type === 'repository') {
      setSelectedRepoId(selection.item.id);
      navigateTo('repositories');
    } else if (selection.type === 'finding') {
      setSelectedRepoId(selection.item.repositoryId);
      setSelectedFindingId(selection.item.id);
      navigateTo('findings');
    } else {
      setSelectedRepoId(selection.item.repositoryId);
      setActiveInvestigationId(selection.item.id);
      navigateTo('investigations');
    }
  };

  const pendingApprovalsCount = repairs.filter((r) => r.approval?.status === 'pending').length;
  const activeRepo = repositories.find((r) => r.id === selectedRepoId);

  if (activeTab === 'home') {
    return <HomeView onNavigate={navigateTo} />;
  }

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      <div
        className={`h-24 px-3.5 flex items-center justify-between border-b shrink-0 ${
          theme === 'dark'
            ? 'border-[#1D3244] bg-[#1B2118]'
            : 'border-[#D2CEBA] bg-transparent'
        }`}
      >
        <button
          onClick={() => navigateTo('home')}
          className="flex items-center justify-center bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-sm"
          title="RASTREA"
        >
          <span className="w-[216px] h-[92px] flex items-center justify-center overflow-hidden">
            {!logoError ? (
              <img
                src="/assets/aistudio/Rastrea_logo_321bd3b7.png"
                alt="RASTREA — Autonomous Authorization Intelligence"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain bg-transparent select-none"
                draggable={false}
              />
            ) : (
              <span className="rastrea-wordmark text-[22px] whitespace-nowrap">RASTREA</span>
            )}
          </span>
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-[#89A4B8] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#6A8396] dark:text-[#6B879B]">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              let count: number | null = null;
              let countTone = 'text-[#5C7688] dark:text-[#7E99AD]';

              if (item.key === 'repositories' && repositories.length > 0) {
                count = repositories.length;
              } else if (item.key === 'findings' && findings.length > 0) {
                count = findings.length;
              } else if (item.key === 'repairs' && pendingApprovalsCount > 0) {
                count = pendingApprovalsCount;
                countTone = 'text-amber-600 dark:text-amber-400 font-medium';
              }

              return (
                <button
                  key={item.key}
                  onClick={() => navigateTo(item.key)}
                  className={`relative w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-[13px] rounded-md transition-all duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                    isActive
                      ? 'bg-teal-500/10 dark:bg-teal-400/12 text-teal-900 dark:text-teal-200 font-medium'
                      : 'text-[#486274] dark:text-[#89A4B8] hover:text-[#0B1722] dark:hover:text-[#EFF6F8] hover:bg-[#EBF2F5] dark:hover:bg-[#132333]'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-teal-700 dark:bg-teal-400"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive ? 'text-teal-700 dark:text-teal-300' : 'text-[#6A8396] dark:text-[#6B879B]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count !== null && (
                    <span className={`font-mono tabular-nums text-[11px] shrink-0 ${countTone}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#D3E0E6] dark:border-[#1D3244] space-y-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] hover:bg-[#EBF2F5] dark:hover:bg-[#192E42] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-teal-700" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] hover:bg-[#EBF2F5] dark:hover:bg-[#192E42] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer transition-colors shrink-0 whitespace-nowrap"
          >
            <Keyboard className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
            <span className="font-mono text-[11px]">?</span>
          </button>
        </div>
        <PWAInstallButton />
      </div>
    </div>
  );

  return (
    <div className="rastrea-app min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 border-r border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#060E16]/65"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[256px] max-w-[85vw] bg-white dark:bg-[#0D1824] border-r border-[#D3E0E6] dark:border-[#1D3244] h-full z-10">
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Contextual Breadcrumb Bar + Global Search */}
        <header className="sticky top-0 z-30 h-16 px-3 sm:px-6 lg:px-8 border-b border-[#D3E0E6] dark:border-[#1D3244] bg-white/95 dark:bg-[#0D1824]/95 backdrop-blur-xs flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-none">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-md text-[#486274] dark:text-[#89A4B8] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <button
                onClick={() => navigateTo('home')}
                className="hidden sm:block font-display font-semibold text-[#0B1722] dark:text-[#EFF6F8] hover:text-teal-700 dark:hover:text-teal-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                RASTREA
              </button>
              <span className="hidden sm:inline text-[#89A4B8]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#486274] dark:text-[#B4C8D6] truncate max-w-[76px] sm:max-w-[140px]">
                {SECTION_LABELS[activeTab]}
              </span>
              {activeRepo && activeTab !== 'overview' && (
                <>
                  <span className="hidden xl:inline text-[#89A4B8]" aria-hidden="true">
                    /
                  </span>
                  <span className="hidden xl:inline font-mono text-[11px] text-[#5C7688] dark:text-[#7E99AD] truncate max-w-[180px]">
                    {activeRepo.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <GlobalHeaderSearch
            repositories={repositories}
            findings={findings}
            investigations={investigations}
            onSelect={handleGlobalSearchSelect}
            focusSignal={searchFocusSignal}
          />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="How RASTREA works"
              title="How it works"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#132333] hover:bg-[#EBF2F5] dark:hover:bg-[#192E42] text-[#0B1722] dark:text-[#DCE9F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <AlertCircle className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span className="hidden md:inline">How it works</span>
            </button>
            <button
              aria-label="New audit"
              title="New audit"
              onClick={() => navigateTo('investigations')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Audit</span>
            </button>
          </div>
        </header>

        {/* Main Content Stage */}
        <main className="rastrea-main flex-1 w-full max-w-[1480px] mx-auto px-4 sm:px-5 lg:px-6 py-4">
          {actionError && (
            <div className="mb-4 px-3.5 py-2.5 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400 flex items-center justify-between gap-3">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="p-0.5 hover:opacity-80 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 bg-[#DCE7EC] dark:bg-[#132333] rounded-md" />
              <div className="h-[320px] bg-white/80 dark:bg-[#0D1824] rounded-lg border border-[#D3E0E6] dark:border-[#1D3244]" />
            </div>
          ) : (
            <React.Suspense
              fallback={
                <div className="h-[320px] rounded-lg border border-[#D3E0E6] bg-white/80 dark:border-[#1D3244] dark:bg-[#0D1824]" />
              }
            >
              <div key={activeTab} className="rastrea-settle">
                {activeTab === 'overview' && (
                  <OverviewView
                    stats={stats}
                    findingsTrend={findingsTrend}
                    recentLogs={auditLogs}
                    latestBenchmark={latestBenchmark}
                    repositories={repositories}
                    findings={findings}
                    verifications={verifications}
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
                    selectedFindingId={selectedFindingId}
                    onSelectFinding={setSelectedFindingId}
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
                    onRefresh={refreshAll}
                  />
                )}
              </div>
            </React.Suspense>
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-[#D3E0E6] dark:border-[#1D3244] px-4 sm:px-6 lg:px-8 py-3">
          <div className="max-w-[1480px] mx-auto flex items-center justify-between text-xs text-[#5C7688] dark:text-[#7E99AD]">
            <div className="flex items-center gap-2">
              <span className="font-display font-semibold text-[#0B1722] dark:text-[#DCE9F0]">
                RASTREA
              </span>
              <span aria-hidden="true">·</span>
              <span>Authorization Auditor</span>
            </div>
          </div>
        </footer>
      </div>

      <OfflineIndicator />
      <HowItWorksModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onNavigate={(t) => navigateTo(t as NavKey)}
      />
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onTriggerAction={handleShortcutAction}
      />
    </div>
  );
}
