import React, { useState } from 'react';
import { RefreshCw, Sun, Moon } from 'lucide-react';
import { api } from '../lib/api';
import type { SIEHealthStatus } from '../../shared/types';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  sie: SIEHealthStatus | null;
  geminiConfigured: boolean;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  sie,
  geminiConfigured,
  onRefresh,
}) => {
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveSie, setLiveSie] = useState<SIEHealthStatus | null>(sie);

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

  const currentSie = liveSie || sie;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Platform Settings & Safety Policy
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Configure appearance, verify Superlinked SIE connectivity, and review enforced agent permission boundaries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Appearance & Integrations */}
        <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#DCE4EC] dark:border-[#1B2638] pb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Interface Theme</h2>
              <p className="text-xs text-slate-500 mt-0.5">Dark-first engineering workspace with optional light mode.</p>
            </div>
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                Superlinked Inference Engine (SIE) Diagnostics
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSyncAllSie}
                  disabled={syncing || checking}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing Vectors...' : 'Re-index All with SIE'}
                </button>
                <button
                  onClick={handleCheckSie}
                  disabled={checking || syncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  Test SIE Connection
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded bg-slate-50 dark:bg-[#080D14] border border-[#DCE4EC] dark:border-[#1B2638] font-mono text-[11px]">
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
              <div className="col-span-2">
                <span className="text-slate-500">SIE_API_KEY Secret:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">
                  {currentSie?.configured
                    ? currentSie?.reachable
                      ? 'Configured and verified against SIE Serverless'
                      : 'Configured on server (verification failed — check Settings -> Secrets)'
                    : 'Not configured (configure in Settings -> Secrets)'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500">GEMINI_API_KEY Secret:</span>{' '}
                <span className="text-slate-800 dark:text-slate-200">
                  {geminiConfigured ? 'Configured on server (gemini-4-hydrogen)' : 'Not configured (using deterministic orchestrator)'}
                </span>
              </div>
              {currentSie?.lastError && (
                <div className="col-span-2 text-amber-600 dark:text-amber-400 break-words">
                  Status Detail: {currentSie.lastError}
                </div>
              )}
              {syncMessage && (
                <div className="col-span-2 text-teal-600 dark:text-teal-400 break-words">
                  {syncMessage}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Permission Boundaries */}
        <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-3">
            Enforced Safety & Permission Model
          </h2>
          <div className="space-y-4 text-xs">
            <div>
              <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                Allowed Without Approval
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Repository indexing, read-only code & SIE semantic search, AST/SQL inspection, authorization graph construction, finding generation, repair planning, and patch previews.
              </p>
            </div>
            <div className="border-t border-[#DCE4EC] dark:border-[#1B2638] pt-3">
              <div className="font-semibold text-amber-600 dark:text-amber-400">
                Requires Explicit Human Approval
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Applying code patches, writing regression tests, modifying DB migrations, and executing repository test/build suites inside isolated workspaces.
              </p>
            </div>
            <div className="border-t border-[#DCE4EC] dark:border-[#1B2638] pt-3">
              <div className="font-semibold text-red-600 dark:text-red-400">
                Always Blocked
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Deleting repositories, exposing credentials/secrets, executing arbitrary shell commands, modifying production systems, auto-deploying, and pushing to shared branches.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
