import React, { useState } from 'react';
import { RefreshCw, Sun, Moon, HardDriveDownload, Trash2, Terminal } from 'lucide-react';
import { api } from '../lib/api';
import { offlineStore } from '../lib/offlineStore';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';
import type { SIEHealthStatus } from '../../shared/types';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  sie: SIEHealthStatus | null;
  backendRuntime?: string;
  geminiConfigured: boolean;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  sie,
  backendRuntime,
  geminiConfigured,
  onRefresh,
}) => {
  const isOnline = useOnlineStatus();
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveSie, setLiveSie] = useState<SIEHealthStatus | null>(sie);
  const [cacheStats, setCacheStats] = useState(() => offlineStore.getCacheSummary());

  const handleCheckSie = async () => {
    setChecking(true);
    setSyncMessage(null);
    try {
      const status = await api.checkSieHealth();
      setLiveSie(status);
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  const handleSyncAllSie = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const result = await api.syncAllRepositoriesSie();
      setLiveSie(result.sie);
      setSyncMessage(
        result.mode === 'live_sie'
          ? `Synced ${result.vectorsIndexed} symbols across ${result.repositoriesSynced} repositories via Superlinked SIE.`
          : result.error || 'SIE connection unavailable; repositories remain on local fallback vectors.'
      );
      await onRefresh();
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleDownloadSnapshot = async () => {
    setExporting(true);
    try {
      await api.downloadOfflineBackup();
    } finally {
      setExporting(false);
      setCacheStats(offlineStore.getCacheSummary());
    }
  };

  const handleClearCache = () => {
    offlineStore.clearCache();
    setCacheStats(offlineStore.getCacheSummary());
  };

  const currentSie = liveSie || sie;

  return (
    <div className="space-y-10">
      <div className="border-b border-[#D8E2EC] dark:border-[#1A2638] pb-6">
        <h1 className="font-display text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
          Runtime Diagnostics, Offline &amp; Governance
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
          Inspect Python 3.11 + Superlinked SIE runtime health, install RASTREA locally as an offline PWA, export snapshots to your device, and review enforced safety boundaries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Python & Superlinked SIE Diagnostics */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center justify-between border-b border-[#D8E2EC] dark:border-[#1A2638] pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Inference &amp; Theme Environment
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dark-first obsidian architectural studio with high-contrast light mode.
              </p>
            </div>
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white dark:bg-[#0B111B] hover:border-teal-500/60 text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-teal-600" />}
              {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                Python Backend &amp; Superlinked SIE Diagnostics
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSyncAllSie}
                  disabled={syncing || checking || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing Vectors...' : 'Re-index All with SIE'}
                </button>
                <button
                  onClick={handleCheckSie}
                  disabled={checking || syncing || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] hover:border-teal-500/60 disabled:opacity-50 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  Test SIE Connection
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] font-mono text-[11px]">
              <div className="sm:col-span-2">
                <span className="text-slate-500">Backend Runtime:</span>{' '}
                <span className="text-teal-700 dark:text-teal-300">
                  {backendRuntime || 'Python 3.11 (ThreadingHTTPServer + sqlite3)'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Endpoint:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">{currentSie?.baseUrl}</span>
              </div>
              <div>
                <span className="text-slate-500">Mode:</span>{' '}
                <span className={currentSie?.mode === 'live_sie' ? 'text-emerald-500' : 'text-amber-500'}>
                  {currentSie?.mode}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Encode Model:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">{currentSie?.encodeModel}</span>
              </div>
              <div>
                <span className="text-slate-500">Score Model:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">{currentSie?.scoreModel}</span>
              </div>
              {currentSie?.vectorStats && (
                <>
                  <div>
                    <span className="text-slate-500">Live SIE Vectors:</span>{' '}
                    <span className="tabular-nums text-emerald-500">
                      {currentSie.vectorStats.liveSieVectors}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Fallback Vectors:</span>{' '}
                    <span className="tabular-nums text-amber-500">
                      {currentSie.vectorStats.fallbackVectors}
                    </span>
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <span className="text-slate-500">SIE_API_KEY Secret:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">
                  {currentSie?.configured
                    ? currentSie?.reachable
                      ? 'Configured and verified against SIE Serverless'
                      : 'Configured on server (verification failed — check Settings -> Secrets)'
                    : 'Not configured (using deterministic local fallback)'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">GEMINI_API_KEY Secret:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">
                  {geminiConfigured ? 'Configured on server (gemini-4-hydrogen)' : 'Not configured (using deterministic orchestrator)'}
                </span>
              </div>
              {currentSie?.lastError && (
                <div className="sm:col-span-2 text-amber-600 dark:text-amber-400 break-words">
                  Status Detail: {currentSie.lastError}
                </div>
              )}
              {syncMessage && (
                <div className="sm:col-span-2 text-teal-600 dark:text-teal-400 break-words">
                  {syncMessage}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Offline PWA & Local Device Storage */}
        <div className="lg:col-span-5 space-y-5 border-t lg:border-t-0 lg:border-l border-[#D8E2EC] dark:border-[#1A2638] pt-6 lg:pt-0 lg:pl-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Offline Availability &amp; Local Export
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Install as a standalone PWA or export snapshots locally.
              </p>
            </div>
            <PWAInstallButton alwaysShowGuideFallback />
          </div>

          <div className="grid grid-cols-3 gap-4 py-3 border-b border-[#D8E2EC] dark:border-[#1A2638] font-mono text-xs">
            <div>
              <div className="text-[11px] text-slate-500">Network</div>
              <div className={isOnline ? 'text-emerald-500 mt-0.5 font-medium' : 'text-amber-500 mt-0.5 font-medium'}>
                {isOnline ? 'Online' : 'Offline Cache'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Cached Repos</div>
              <div className="text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {cacheStats.cachedRepos} ({Math.round(cacheStats.bytes / 1024)} KB)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Cached Findings</div>
              <div className="text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {cacheStats.cachedFindings}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadSnapshot}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              {exporting ? 'Preparing Snapshot...' : 'Save Audit Snapshot (.json)'}
            </button>
            <button
              onClick={handleClearCache}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] hover:border-teal-500/60 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Local Cache
            </button>
          </div>

          <div className="pt-2 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
              <Terminal className="w-3.5 h-3.5 text-teal-500" />
              Run Offline Standalone on Your Device
            </div>
            <pre className="p-3.5 rounded-lg bg-[#04070B] border border-[#1E2B3E] font-mono text-[11px] text-slate-200 overflow-x-auto">
{`pnpm run build
python3 -m python_backend.server --port 3000
# or run ./run-local.sh`}
            </pre>
          </div>
        </div>
      </div>

      {/* Permission Boundaries */}
      <div className="border-t border-[#D8E2EC] dark:border-[#1A2638] pt-8 space-y-5">
        <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
          Enforced Safety &amp; Permission Boundaries
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-emerald-600 dark:text-emerald-400">
              01. Allowed Without Approval
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Repository indexing, read-only code &amp; SIE semantic search, AST/SQL inspection, authorization graph construction, finding generation, repair planning, and patch previews.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-amber-600 dark:text-amber-400">
              02. Requires Explicit Human Approval
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Applying code patches, writing regression tests, modifying DB migrations, and executing repository test/build suites inside isolated workspaces.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-red-600 dark:text-red-400">
              03. Always Blocked
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Deleting repositories, exposing credentials/secrets, executing arbitrary shell commands, modifying production systems, auto-deploying, and pushing to shared branches.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
