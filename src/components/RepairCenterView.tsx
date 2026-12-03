import React, { useState } from 'react';
import { Check, X, Play, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const renderUnifiedDiff = (diffText: string) => {
    return diffText.split(/\r?\n/).map((line, i) => {
      let cls = 'text-slate-300';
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
    <div className="space-y-8">
      <div className="border-b border-[#D8E2EC] dark:border-[#1A2638] pb-6">
        <h1 className="font-display text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
          Patch Atelier &amp; Human Gate
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
          Inspect unified or side-by-side diffs and generated regression tests, record explicit human approval, and apply changes exclusively inside an isolated sandbox copy.
        </p>
      </div>

      {error && (
        <div className="p-3.5 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {lastVerification && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#D8E2EC] dark:border-[#1A2638] pb-6 lg:pb-0 lg:pr-6">
          <div className="pb-3 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-[#D8E2EC] dark:border-[#1A2638]">
            Repair Plans ({repairs.length})
          </div>
          {repairs.length === 0 ? (
            <div className="py-6 text-xs text-slate-500">
              No repair plans generated yet. Run an investigation or generate a patch from Findings.
            </div>
          ) : (
            <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
              {repairs.map((plan) => (
                <button
                  key={plan.id}
                  onClick={() => setSelectedId(plan.id)}
                  className={`w-full text-left py-4 px-3 -mx-1 rounded-md transition-colors cursor-pointer ${
                    selected?.id === plan.id
                      ? 'bg-teal-500/10 dark:bg-teal-500/12'
                      : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.025]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-500">{repoName(plan.repositoryId)}</span>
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
                  <div className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {plan.title}
                  </div>
                  <div className="mt-1.5 text-[11px] font-mono text-slate-500">
                    {plan.patches?.length || 0} file(s) · Approval: {plan.approval?.status || 'pending'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-6">
          {selected ? (
            <div className="space-y-6">
              <div className="border-b border-[#D8E2EC] dark:border-[#1A2638] pb-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                    {selected.title}
                  </h2>
                  <div className="flex items-center gap-1 p-1 rounded-md bg-slate-200/70 dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E]">
                    <button
                      onClick={() => setDiffMode('unified')}
                      className={`px-3 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                        diffMode === 'unified'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      Unified Diff
                    </button>
                    <button
                      onClick={() => setDiffMode('side-by-side')}
                      className={`px-3 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                        diffMode === 'side-by-side'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      Side-by-Side
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {selected.summary}
                </p>
                <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-md p-3">
                  <strong>Risk &amp; Side-Effect Assessment:</strong> {selected.riskNotes}
                </div>
              </div>

              {/* Human Approval Gate */}
              <div className="rounded-xl border border-[#D8E2EC] dark:border-[#1E2B3E] p-4 bg-white/80 dark:bg-[#0B111B]/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="w-4 h-4 text-teal-500" />
                    Human Approval Gate — Status:{' '}
                    <span className="font-mono uppercase">{selected.approval?.status || 'missing'}</span>
                  </div>
                  {selected.approval?.decidedBy && (
                    <span className="font-mono text-[11px] text-slate-500">
                      Decided by {selected.approval.decidedBy}
                    </span>
                  )}
                </div>

                {selected.approval?.status === 'pending' && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Reviewer justification / approval note (optional)"
                      className="flex-1 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#060A10] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
                    />
                    <button
                      onClick={() => handleDecision(selected.approval!.id, 'approved')}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve Patch
                    </button>
                    <button
                      onClick={() => handleDecision(selected.approval!.id, 'rejected')}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-[11px] text-slate-500 font-mono">
                    {selected.isolatedWorkspacePath
                      ? `Isolated Workspace: ${selected.isolatedWorkspacePath}`
                      : 'Original repository remains untouched until isolated execution.'}
                  </div>
                  <button
                    onClick={() => handleApplyAndVerify(selected.id)}
                    disabled={busy || selected.approval?.status === 'rejected'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busy ? 'Applying & Testing...' : 'Apply in Isolated Workspace & Run Tests'}
                  </button>
                </div>
              </div>

              {/* Code Diff Canvas */}
              <div className="space-y-4">
                {(selected.patches || []).map((patch) => (
                  <div
                    key={patch.id}
                    className="rounded-xl overflow-hidden border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white dark:bg-[#05080E]"
                  >
                    <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B111B] border-b border-[#D8E2EC] dark:border-[#1E2B3E] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {patch.filePath}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {patch.isRegressionTest ? 'Regression Test' : 'Production Fix'} · {patch.changeType}
                      </span>
                    </div>
                    <div className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 border-b border-[#D8E2EC] dark:border-[#1E2B3E]">
                      {patch.rationale}
                    </div>
                    {diffMode === 'unified' ? (
                      <div className="text-[11px] font-mono overflow-x-auto py-2.5 bg-[#04070B]">
                        {renderUnifiedDiff(patch.unifiedDiff)}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E2B3E] text-[11px] font-mono bg-[#04070B]">
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[10px] uppercase text-red-400 mb-2 font-semibold">
                            Original
                          </div>
                          <pre className="text-slate-400">{patch.originalContent}</pre>
                        </div>
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[10px] uppercase text-emerald-400 mb-2 font-semibold">
                            Proposed
                          </div>
                          <pre className="text-slate-200">{patch.proposedContent}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a repair plan to inspect diffs and record human approval.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
