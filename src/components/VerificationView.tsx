import React, { useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Terminal, ShieldCheck } from 'lucide-react';
import sandboxVaultImg from '../assets/images/sandbox_verification_vault_1796375083428.jpg';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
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
  const [imgError, setImgError] = useState(false);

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
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
          <Terminal className="w-4 h-4 text-teal-700 dark:text-teal-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              Verification
            </h1>
            <HelpTip
              title="Sandbox Verification"
              description="Shows automated test results after a repair patch is applied in a temporary copy. Your original repository files are never modified."
            />
          </div>
          <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
            Sandbox test results for approved fixes.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] bg-[#F7FAFB] dark:bg-[#132333]/65">
            Test Runs ({verifications.length})
          </div>
          {verifications.length === 0 ? (
            <div className="p-6 text-xs text-[#5C7688] dark:text-[#89A4B8]">
              No verification runs yet. Approve and apply a patch in Repairs to execute isolated tests.
            </div>
          ) : (
            <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {verifications.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setSelectedId(v.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected?.id === v.id
                      ? 'bg-teal-500/10 dark:bg-teal-400/10 border-l-2 border-l-teal-700 dark:border-l-teal-400'
                      : 'hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0B1722] dark:text-[#EFF6F8] truncate">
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
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#7E99AD]">
                    {v.testsPassed} passed · {v.testsFailed} failed · exit {v.exitCode} · {v.durationMs}ms
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 p-5">
          {selected ? (
            <div className="space-y-5">
              {/* Sandbox Visual Header Strip */}
              <div className="relative h-28 rounded-md overflow-hidden border border-[#D3E0E6] dark:border-[#1D3244] bg-[#060E16]">
                {!imgError ? (
                  <img
                    src={sandboxVaultImg}
                    alt="Isolated patch verification sandbox enclosure"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover object-center opacity-75"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#0D1824]">
                    <ShieldCheck className="w-8 h-8 text-teal-400/40" />
                  </div>
                )}
                <div className="absolute inset-0 bg-[#060E16]/82" />
                <div className="absolute inset-0 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-teal-300">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Isolated Workspace Execution
                    </div>
                    <h2 className="font-display text-base font-semibold text-white mt-0.5">
                      {repoName(selected.repositoryId)} — {selected.id}
                    </h2>
                    <div className="text-[11px] font-mono text-[#B9CBD6] truncate max-w-md">
                      {selected.isolatedWorkspacePath}
                    </div>
                  </div>
                  <button
                    onClick={() => handleRerun(selected.repairPlanId)}
                    disabled={rerunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 border border-teal-500/40 text-white cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rerunning ? 'animate-spin' : ''}`} />
                    Re-run Isolated Tests
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 divide-x divide-y sm:divide-y-0 divide-[#D3E0E6] dark:divide-[#1D3244] border border-[#D3E0E6] dark:border-[#1D3244] rounded-md bg-[#F7FAFB] dark:bg-[#08111A] text-xs">
                <div className="p-3">
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Status</div>
                  <div
                    className={`mt-1 text-sm font-mono font-semibold uppercase ${
                      selected.status === 'passed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {selected.status}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Exit Code</div>
                  <div className="mt-1 text-sm font-mono tabular-nums text-[#0B1722] dark:text-[#EFF6F8]">
                    {selected.exitCode}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Passed</div>
                  <div className="mt-1 text-sm font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {selected.testsPassed}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Failed</div>
                  <div className="mt-1 text-sm font-mono tabular-nums text-red-600 dark:text-red-400">
                    {selected.testsFailed}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8]">Duration</div>
                  <div className="mt-1 text-sm font-mono tabular-nums text-[#0B1722] dark:text-[#EFF6F8]">
                    {selected.durationMs}ms
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  <Terminal className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
                  Runner Output
                </div>
                <pre className="p-4 rounded-md bg-[#060E16] border border-[#1D3244] text-[#DCE9F0] font-mono text-xs leading-5 overflow-x-auto max-h-[440px]">
                  {selected.outputLog}
                </pre>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <Terminal className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                Select a verification run to inspect test output.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
