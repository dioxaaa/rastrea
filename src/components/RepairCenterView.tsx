import React, { useState } from 'react';
import {
  Check,
  X,
  Play,
  ShieldCheck,
  Wrench,
  FileDiff,
  FlaskConical,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
import type { RepairPlan, Repository, VerificationRun } from '../../shared/types';

interface RepairCenterViewProps {
  repairs: RepairPlan[];
  repositories: Repository[];
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

export const RepairCenterView: React.FC<RepairCenterViewProps> = ({
  repairs,
  repositories,
  onRefresh,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [diffMode, setDiffMode] = useState<'unified' | 'side-by-side'>('unified');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastVerification, setLastVerification] = useState<VerificationRun | null>(null);

  const selected = repairs.find((r) => r.id === selectedId) || repairs[0] || null;
  const repoName = (id: string) => repositories.find((r) => r.id === id)?.name || id;

  const handleDecision = async (approvalId: string, decision: 'approved' | 'rejected') => {
    setBusy(true);
    setError(null);
    try {
      await api.decideApproval(approvalId, decision, comment.trim() || undefined);
      setComment('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAndVerify = async (planId: string) => {
    setBusy(true);
    setError(null);
    setLastVerification(null);
    try {
      const res = await api.applyRepair(planId);
      setLastVerification(res.verification);
      await onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith('Repair plan not found:')) {
        await onRefresh();
        setError('This repair plan is no longer available on the server. The repair list was refreshed; generate a new plan if needed.');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const renderUnifiedDiff = (diffText: string) => {
    return diffText.split(/\r?\n/).map((line, i) => {
      let cls = 'text-[#DCE9F0]';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        cls = 'bg-emerald-500/15 text-emerald-300';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        cls = 'bg-red-500/15 text-red-300';
      } else if (line.startsWith('@@')) {
        cls = 'text-teal-400';
      }
      return (
        <div key={i} className={`px-3.5 py-0.5 whitespace-pre ${cls}`}>
          {line || ' '}
        </div>
      );
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
          <Wrench className="w-4 h-4 text-teal-700 dark:text-teal-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              Repairs &amp; Approvals
            </h1>
            <HelpTip
              title="Repairs & Approvals"
              description="Nothing changes without your approval. Review the proposed code diff here, click Approve, and then run the fix in an isolated sandbox copy."
            />
          </div>
          <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
            Approve fixes and test them in a sandbox.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {lastVerification && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            lastVerification.status === 'passed'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
          }`}
        >
          <div>
            <strong>
              Isolated Verification {lastVerification.status === 'passed' ? 'Passed' : 'Failed'}:
            </strong>{' '}
            {lastVerification.testsPassed} passed, {lastVerification.testsFailed} failed (exit code{' '}
            {lastVerification.exitCode}, {lastVerification.durationMs}ms)
          </div>
          <button
            onClick={() => onNavigate('verification')}
            className="underline font-medium whitespace-nowrap cursor-pointer"
          >
            View Test Output
          </button>
        </div>
      )}

      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] bg-[#F7FAFB] dark:bg-[#132333]/65">
            Repair Plans ({repairs.length})
          </div>
          {repairs.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <Wrench className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                No repair plans generated yet. Run an investigation or generate a patch from Findings.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {repairs.map((plan) => (
                <button
                  key={plan.id}
                  onClick={() => setSelectedId(plan.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected?.id === plan.id
                      ? 'bg-teal-500/10 dark:bg-teal-400/10 border-l-2 border-l-teal-700 dark:border-l-teal-400'
                      : 'hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-[#5C7688] dark:text-[#89A4B8]">{repoName(plan.repositoryId)}</span>
                    <span
                      className={
                        plan.status === 'applied'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : plan.status === 'rejected'
                          ? 'text-red-600 dark:text-red-400'
                          : plan.status === 'approved'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {plan.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    {plan.title}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-[#5C7688] dark:text-[#7E99AD]">
                    {plan.patches?.length || 0} file(s) · Approval: {plan.approval?.status || 'pending'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 p-5 space-y-5">
          {selected ? (
            <div className="space-y-5">
              <div className="pb-4 border-b border-[#D3E0E6] dark:border-[#1D3244] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    {selected.title}
                  </h2>
                  <div className="flex items-center gap-1 p-1 rounded-md bg-[#EBF2F5] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244]">
                    <button
                      onClick={() => setDiffMode('unified')}
                      className={`px-2.5 py-1 text-xs rounded cursor-pointer whitespace-nowrap transition-colors ${
                        diffMode === 'unified'
                          ? 'bg-white dark:bg-[#132333] text-[#0B1722] dark:text-[#EFF6F8] font-medium shadow-xs'
                          : 'text-[#5C7688] dark:text-[#89A4B8]'
                      }`}
                    >
                      Unified
                    </button>
                    <button
                      onClick={() => setDiffMode('side-by-side')}
                      className={`px-2.5 py-1 text-xs rounded cursor-pointer whitespace-nowrap transition-colors ${
                        diffMode === 'side-by-side'
                          ? 'bg-white dark:bg-[#132333] text-[#0B1722] dark:text-[#EFF6F8] font-medium shadow-xs'
                          : 'text-[#5C7688] dark:text-[#89A4B8]'
                      }`}
                    >
                      Side-by-Side
                    </button>
                  </div>
                </div>
                <p className="text-xs text-[#486274] dark:text-[#B9CBD6] leading-relaxed">
                  {selected.summary}
                </p>
                <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-md p-3 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Risk Assessment:</strong> {selected.riskNotes}
                  </div>
                </div>
              </div>

              {/* Human Approval Bar */}
              <div className="rounded-md border border-[#D3E0E6] dark:border-[#1D3244] p-4 bg-[#F7FAFB] dark:bg-[#132333]/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    Approval Gate —{' '}
                    <span className="font-mono uppercase">{selected.approval?.status || 'missing'}</span>
                  </div>
                  {selected.approval?.decidedBy && (
                    <span className="font-mono text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                      Reviewed by {selected.approval.decidedBy}
                    </span>
                  )}
                </div>

                {selected.approval?.status === 'pending' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Reviewer note (optional)"
                      className="flex-1 px-3 py-2 text-xs rounded-md bg-white dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                    />
                    <button
                      onClick={() => handleDecision(selected.approval!.id, 'approved')}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() => handleDecision(selected.approval!.id, 'rejected')}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="min-w-0 max-w-full break-all text-[11px] text-[#5C7688] dark:text-[#89A4B8] font-mono">
                    {selected.isolatedWorkspacePath
                      ? `Sandbox: ${selected.isolatedWorkspacePath}`
                      : 'Source repository stays unmodified until isolated test verification.'}
                  </div>
                  <button
                    onClick={() => handleApplyAndVerify(selected.id)}
                    disabled={busy || selected.approval?.status === 'rejected'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busy ? 'Applying & Testing...' : 'Apply in Sandbox & Run Tests'}
                  </button>
                </div>
              </div>

              {/* Code Diffs */}
              <div className="space-y-4">
                {(selected.patches || []).map((patch) => (
                  <div
                    key={patch.id}
                    className="rounded-md overflow-hidden border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#060E16]"
                  >
                    <div className="px-3.5 py-2.5 bg-[#F7FAFB] dark:bg-[#132333] border-b border-[#D3E0E6] dark:border-[#1D3244] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                        {patch.isRegressionTest ? (
                          <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <FileDiff className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                        )}
                        {patch.filePath}
                      </span>
                      <span className="text-[11px] font-mono text-[#5C7688] dark:text-[#89A4B8]">
                        {patch.isRegressionTest ? 'Regression Test' : 'Production Fix'} · {patch.changeType}
                      </span>
                    </div>
                    <div className="px-3.5 py-2 text-xs text-[#486274] dark:text-[#89A4B8] border-b border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB]/70 dark:bg-[#0D1824]">
                      {patch.rationale}
                    </div>
                    {diffMode === 'unified' ? (
                      <div className="text-xs leading-5 font-mono overflow-x-auto py-2.5 bg-[#060E16]">
                        {renderUnifiedDiff(patch.unifiedDiff)}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1D3244] text-xs leading-5 font-mono bg-[#060E16]">
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[11px] text-red-400 mb-2 font-semibold">
                            Original
                          </div>
                          <pre className="text-[#89A4B8]">{patch.originalContent}</pre>
                        </div>
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[11px] text-emerald-400 mb-2 font-semibold">
                            Proposed
                          </div>
                          <pre className="text-[#DCE9F0]">{patch.proposedContent}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <Wrench className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                Select a repair plan to review diffs and test patches.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
