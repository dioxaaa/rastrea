import React, { useState } from 'react';
import {
  RefreshCw,
  Sun,
  Moon,
  HardDriveDownload,
  Trash2,
  Terminal,
  SlidersHorizontal,
  Cpu,
  CheckCircle2,
  ShieldCheck,
  ShieldBan,
  Wifi,
  WifiOff,
} from 'lucide-react';
import sandboxVaultImg from '../assets/images/sandbox_verification_vault_1796375083428.jpg';
import { api } from '../lib/api';
import { offlineStore } from '../lib/offlineStore';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';
import { MCPServersPanel } from './MCPServersPanel';
import type { SIEHealthStatus } from '../../shared/types';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  sie: SIEHealthStatus | null;
  backendRuntime?: string;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  sie,
  backendRuntime,
  onRefresh,
}) => {
  const isOnline = useOnlineStatus();
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveSie, setLiveSie] = useState<SIEHealthStatus | null>(sie);
  const [cacheStats, setCacheStats] = useState(() => offlineStore.getCacheSummary());
  const [imgError, setImgError] = useState(false);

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
          : result.error || 'SIE connection unavailable; repositories remain on local vector adapter.'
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
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
          <SlidersHorizontal className="w-4 h-4 text-teal-700 dark:text-teal-400" />
        </div>
        <div>
          <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
            Settings &amp; Runtime
          </h1>
          <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
            Runtime health, external tool connections, offline cache, and safety rules.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Runtime & SIE */}
        <div className="lg:col-span-7 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-[#F7FAFB] dark:bg-[#132333] border border-[#D3E0E6] dark:border-[#1D3244] flex items-center justify-center shrink-0">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4 text-teal-400" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  Appearance
                </h2>
                <p className="text-xs text-[#5C7688] dark:text-[#89A4B8] mt-0.5">
                  Switch dark or light theme.
                </p>
              </div>
            </div>
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] hover:bg-[#EBF2F5] dark:hover:bg-[#192D42] text-[#0B1722] dark:text-[#EFF6F8] cursor-pointer whitespace-nowrap transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#0B1722]" />
              )}
              {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  Python &amp; Superlinked SIE
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSyncAllSie}
                  disabled={syncing || checking || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Sync SIE Vectors'}
                </button>
                <button
                  onClick={handleCheckSie}
                  disabled={checking || syncing || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#F7FAFB] dark:hover:bg-[#132333] disabled:opacity-50 text-[#0B1722] dark:text-[#EFF6F8] cursor-pointer whitespace-nowrap transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  Test Connection
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] font-mono text-[11px]">
              <div className="sm:col-span-2">
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Backend Runtime:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#EFF6F8]">
                  {backendRuntime || 'Python 3.11 (ThreadingHTTPServer + sqlite3)'}
                </span>
              </div>
              <div>
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Endpoint:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#DCE9F0]">{currentSie?.baseUrl}</span>
              </div>
              <div>
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Mode:</span>{' '}
                <span className={currentSie?.mode === 'live_sie' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {currentSie?.mode}
                </span>
              </div>
              <div>
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Encode Model:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#DCE9F0]">{currentSie?.encodeModel}</span>
              </div>
              <div>
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Score Model:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#DCE9F0]">{currentSie?.scoreModel}</span>
              </div>
              {currentSie?.vectorStats && (
                <>
                  <div>
                    <span className="text-[#5C7688] dark:text-[#89A4B8]">Live Vectors:</span>{' '}
                    <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                      {currentSie.vectorStats.liveSieVectors}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#5C7688] dark:text-[#89A4B8]">Local Vectors:</span>{' '}
                    <span className="tabular-nums text-amber-600 dark:text-amber-400">
                      {currentSie.vectorStats.fallbackVectors}
                    </span>
                  </div>
                </>
              )}
              <div className="sm:col-span-2">
                <span className="text-[#5C7688] dark:text-[#89A4B8]">Orchestration:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#EFF6F8]">
                  Superlinked SIE Multi-Layer Cross-Encoder + AST/SQL Analyzer
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[#5C7688] dark:text-[#89A4B8]">SIE_API_KEY:</span>{' '}
                <span className="text-[#0B1722] dark:text-[#DCE9F0]">
                  {currentSie?.configured
                    ? currentSie?.reachable
                      ? 'Configured and verified against Superlinked SIE'
                      : 'Configured on server (local vector adapter active — verify unmasked sk-sie-... key)'
                    : 'Not configured (using local vector adapter)'}
                </span>
              </div>
              {currentSie?.lastError && (
                <div className="sm:col-span-2 text-amber-600 dark:text-amber-400 break-words">
                  Detail: {currentSie.lastError}
                </div>
              )}
              {syncMessage && (
                <div className="sm:col-span-2 text-teal-700 dark:text-teal-400 break-words">
                  {syncMessage}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Offline & Local Export */}
        <div className="lg:col-span-5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] divide-y divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
          <div className="relative h-28 bg-[#060E16] overflow-hidden">
            {!imgError ? (
              <img
                src={sandboxVaultImg}
                alt="Local offline storage and isolated execution unit"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover object-center opacity-80"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#0D1824]">
                <HardDriveDownload className="w-8 h-8 text-teal-400/40" />
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 bg-[#060E16]/85 border-t border-white/10 backdrop-blur-xs flex items-end justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-white">
                  Offline Cache &amp; Export
                </div>
                <div className="text-[11px] text-[#B9CBD6]">
                  Local snapshot backup and PWA install
                </div>
              </div>
              <div className="shrink-0">
                <PWAInstallButton alwaysShowGuideFallback />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#D3E0E6] dark:divide-[#1D3244] font-mono text-xs">
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Network</div>
              <div
                className={`inline-flex items-center gap-1 mt-0.5 font-medium ${
                  isOnline
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {isOnline ? 'Online' : 'Offline'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Cached Repos</div>
              <div className="text-[#0B1722] dark:text-[#EFF6F8] tabular-nums mt-0.5">
                {cacheStats.cachedRepos} ({Math.round(cacheStats.bytes / 1024)} KB)
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Findings</div>
              <div className="text-[#0B1722] dark:text-[#EFF6F8] tabular-nums mt-0.5">
                {cacheStats.cachedFindings}
              </div>
            </div>
          </div>

          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadSnapshot}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white cursor-pointer transition-colors"
              >
                <HardDriveDownload className="w-3.5 h-3.5" />
                {exporting ? 'Exporting...' : 'Export Snapshot (.json)'}
              </button>
              <button
                onClick={handleClearCache}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#F7FAFB] dark:hover:bg-[#132333] text-[#486274] dark:text-[#DCE9F0] cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Cache
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                <Terminal className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
                Run Locally
              </div>
              <pre className="p-3 rounded-md bg-[#060E16] border border-[#1D3244] font-mono text-xs leading-5 text-[#DCE9F0] overflow-x-auto">
{`pnpm run build
python3 -m python_backend.server --port 3000
# or run ./run-local.sh`}
              </pre>
            </div>
          </div>
        </div>
      </div>

      <MCPServersPanel />

      {/* Permission Boundaries */}
      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333]/65 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
            Permission Boundaries
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] text-xs">
          <div className="p-4 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Allowed Automatically
            </div>
            <p className="text-[#486274] dark:text-[#89A4B8] leading-relaxed">
              Repository indexing, read-only code and SIE semantic search, AST/SQL inspection, graph construction, finding detection, and diff generation.
            </p>
          </div>
          <div className="p-4 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Requires Human Approval
            </div>
            <p className="text-[#486274] dark:text-[#89A4B8] leading-relaxed">
              Applying code patches, writing regression tests, modifying DB migrations, and executing repository test suites inside isolated workspaces.
            </p>
          </div>
          <div className="p-4 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
              <ShieldBan className="w-3.5 h-3.5" />
              Always Blocked
            </div>
            <p className="text-[#486274] dark:text-[#89A4B8] leading-relaxed">
              Deleting repositories, exposing credentials or secrets, executing arbitrary shell commands, modifying live environments, or pushing branches.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
