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
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const renderUnifiedDiff = (diffText: string) => {
    return diffText.split(/\r?\n/).map((line, i) => {
      let cls = 'text-zinc-300';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        cls = 'bg-emerald-500/15 text-emerald-300';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        cls = 'bg-red-500/15 text-red-300';
      } else if (line.startsWith('@@')) {
        cls = 'text-blue-400';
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
        <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex items-center justify-center shrink-0 mt-0.5">
          <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
              Repairs &amp; Approvals
            </h1>
            <HelpTip
              title="Repairs & Approvals"
              description="Nothing changes without your approval. Review the proposed code diff here, click Approve, and then run the fix in an isolated sandbox copy."
            />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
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

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-50/70 dark:bg-zinc-900/40">
            Repair Plans ({repairs.length})
          </div>
          {repairs.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <Wrench className="w-4 h-4 text-zinc-500" />
              </div>
              <div className="text-xs text-zinc-500">
                No repair plans generated yet. Run an investigation or generate a patch from Findings.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {repairs.map((plan) => (
                <button
                  key={plan.id}
                  onClick={() => setSelectedId(plan.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected?.id === plan.id
                      ? 'bg-blue-50/80 dark:bg-blue-500/10'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-zinc-500">{repoName(plan.repositoryId)}</span>
                    <span
                      className={
                        plan.status === 'applied'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : plan.status === 'rejected'
                          ? 'text-red-600 dark:text-red-400'
                          : plan.status === 'approved'
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {plan.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                    {plan.title}
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-zinc-500">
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
              <div className="pb-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                    {selected.title}
                  </h2>
                  <div className="flex items-center gap-1 p-1 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                    <button
                      onClick={() => setDiffMode('unified')}
                      className={`px-2.5 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                        diffMode === 'unified'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 font-medium shadow-xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      Unified
                    </button>
                    <button
                      onClick={() => setDiffMode('side-by-side')}
                      className={`px-2.5 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                        diffMode === 'side-by-side'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 font-medium shadow-xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      Side-by-Side
                    </button>
                  </div>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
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
              <div className="rounded-md border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50/60 dark:bg-zinc-900/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    Approval Gate —{' '}
                    <span className="font-mono uppercase">{selected.approval?.status || 'missing'}</span>
                  </div>
                  {selected.approval?.decidedBy && (
                    <span className="font-mono text-[11px] text-zinc-500">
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
                      className="flex-1 px-3 py-2 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      onClick={() => handleDecision(selected.approval!.id, 'approved')}
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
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
                  <div className="text-[11px] text-zinc-500 font-mono">
                    {selected.isolatedWorkspacePath
                      ? `Sandbox: ${selected.isolatedWorkspacePath}`
                      : 'Source repository stays unmodified until isolated test verification.'}
                  </div>
                  <button
                    onClick={() => handleApplyAndVerify(selected.id)}
                    disabled={busy || selected.approval?.status === 'rejected'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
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
                    className="rounded-md overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0D1017]"
                  >
                    <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-zinc-950 dark:text-zinc-100">
                        {patch.isRegressionTest ? (
                          <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <FileDiff className="w-3.5 h-3.5 text-blue-500" />
                        )}
                        {patch.filePath}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500">
                        {patch.isRegressionTest ? 'Regression Test' : 'Production Fix'} · {patch.changeType}
                      </span>
                    </div>
                    <div className="px-3.5 py-2 text-xs text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/40">
                      {patch.rationale}
                    </div>
                    {diffMode === 'unified' ? (
                      <div className="text-xs leading-5 font-mono overflow-x-auto py-2.5 bg-[#0D1017]">
                        {renderUnifiedDiff(patch.unifiedDiff)}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-800 text-xs leading-5 font-mono bg-[#0D1017]">
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[11px] text-red-400 mb-2 font-semibold">
                            Original
                          </div>
                          <pre className="text-zinc-400">{patch.originalContent}</pre>
                        </div>
                        <div className="p-3.5 overflow-x-auto">
                          <div className="text-[11px] text-emerald-400 mb-2 font-semibold">
                            Proposed
                          </div>
                          <pre className="text-zinc-200">{patch.proposedContent}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <Wrench className="w-4 h-4 text-zinc-500" />
              </div>
              <div className="text-xs text-zinc-500">
                Select a repair plan to review diffs and test patches.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
