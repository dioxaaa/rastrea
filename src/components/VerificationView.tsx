import React, { useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Terminal } from 'lucide-react';
import { api } from '../lib/api';
import type { Repository, VerificationRun } from '../../shared/types';

interface VerificationViewProps {
  verifications: VerificationRun[];
  repositories: Repository[];
  onRefresh: () => Promise<void>;
}

export const VerificationView: React.FC<VerificationViewProps> = ({
  verifications,
  repositories,
  onRefresh,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = verifications.find((v) => v.id === selectedId) || verifications[0] || null;
  const repoName = (id: string) => repositories.find((r) => r.id === id)?.name || id;

  const handleRerun = async (repairPlanId: string) => {
    setRerunning(true);
    setError(null);
    try {
      await api.rerunVerification(repairPlanId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRerunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
          Verification & Regression Execution
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Real command outputs, exit codes, test counts, and build checks captured from isolated patched workspaces.
        </p>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg divide-y divide-[#DCE4EC] dark:divide-[#1B2638] self-start">
          <div className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Verification Runs ({verifications.length})
          </div>
          {verifications.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No verification runs yet. Approve and apply a repair patch in the Repair Center to execute real tests.
            </div>
          ) : (
            verifications.map((v) => (
              <button
                key={v.id}
                onClick={() => setSelectedId(v.id)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selected?.id === v.id
                    ? 'bg-teal-50/80 dark:bg-teal-950/35'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {repoName(v.repositoryId)}
                  </span>
                  {v.status === 'passed' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> PASSED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-mono text-[11px]">
                      <XCircle className="w-3.5 h-3.5" /> FAILED
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                  {v.testsPassed} passed · {v.testsFailed} failed · exit {v.exitCode} · {v.durationMs}ms
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8">
          {selected ? (
            <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {repoName(selected.repositoryId)} — Run {selected.id}
                  </h2>
                  <div className="text-xs font-mono text-slate-500 mt-1">
                    Workspace: {selected.isolatedWorkspacePath}
                  </div>
                </div>
                <button
                  onClick={() => handleRerun(selected.repairPlanId)}
                  disabled={rerunning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rerunning ? 'animate-spin' : ''}`} />
                  Re-run Isolated Tests
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs border-b border-[#DCE4EC] dark:border-[#1B2638] pb-4">
                <div>
                  <div className="text-slate-500">Status</div>
                  <div
                    className={`mt-1 font-mono font-semibold uppercase ${
                      selected.status === 'passed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {selected.status}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Exit Code</div>
                  <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {selected.exitCode}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Tests Passed</div>
                  <div className="mt-1 font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {selected.testsPassed}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Tests Failed</div>
                  <div className="mt-1 font-mono tabular-nums text-red-600 dark:text-red-400">
                    {selected.testsFailed}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Duration</div>
                  <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {selected.durationMs}ms
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Terminal className="w-3.5 h-3.5" />
                  Executed Commands & Raw Test Runner Output
                </div>
                <pre className="p-4 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-[420px] leading-relaxed">
                  {selected.outputLog}
                </pre>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-8 text-center text-sm text-slate-500">
              Select a verification run to inspect command output and test assertions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
