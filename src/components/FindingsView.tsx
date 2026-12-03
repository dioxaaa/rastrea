import React, { useMemo, useState } from 'react';
import { Wrench, ShieldAlert, CheckCircle2, HelpCircle } from 'lucide-react';
import { api } from '../lib/api';
import type { Finding, Repository } from '../../shared/types';

interface FindingsViewProps {
  findings: Finding[];
  repositories: Repository[];
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

export const FindingsView: React.FC<FindingsViewProps> = ({
  findings,
  repositories,
  onRefresh,
  onNavigate,
}) => {
  const [repoFilter, setRepoFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return findings.filter((f) => {
      if (repoFilter !== 'all' && f.repositoryId !== repoFilter) return false;
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (q && !f.title.toLowerCase().includes(q) && !f.rootCause.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [findings, repoFilter, severityFilter, statusFilter, search]);

  const selected = filtered.find((f) => f.id === selectedId) || filtered[0] || null;

  const handleGenerateRepair = async (findingId: string) => {
    setGenerating(true);
    setError(null);
    try {
      await api.generateRepairForFinding(findingId);
      await onRefresh();
      onNavigate('repairs');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const repoName = (repoId: string) =>
    repositories.find((r) => r.id === repoId)?.name || repoId;

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D8E2EC] dark:border-[#1A2638] pb-6">
        <h1 className="font-display text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
          Cross-Layer Findings Dossier
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
          Evidence-backed authorization inconsistencies cleanly separated between confirmed security drifts and hypotheses queued for human judgment.
        </p>
      </div>

      {error && (
        <div className="p-3.5 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 items-center pb-4 border-b border-[#D8E2EC]/70 dark:border-[#1A2638]/70">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search findings..."
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100 w-60 focus:outline-none focus:border-teal-500"
        />
        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Repositories</option>
          {repositories.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="needs_human_review">Needs Human Review</option>
          <option value="repaired">Repaired</option>
          <option value="verified">Verified</option>
          <option value="verification_failed">Verification Failed</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#D8E2EC] dark:border-[#1A2638] pb-6 lg:pb-0 lg:pr-6">
          <div className="pb-3 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-[#D8E2EC] dark:border-[#1A2638]">
            Findings ({filtered.length})
          </div>
          {filtered.length === 0 ? (
            <div className="py-6 text-xs text-slate-500">
              No findings match your filters. Run an investigation to populate findings.
            </div>
          ) : (
            <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
              {filtered.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSelectedId(f.id)}
                  className={`w-full text-left py-4 px-3 -mx-1 rounded-md transition-colors cursor-pointer ${
                    selected?.id === f.id
                      ? 'bg-teal-500/10 dark:bg-teal-500/12'
                      : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.025]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span
                      className={
                        f.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400 font-semibold uppercase'
                          : f.severity === 'high'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold uppercase'
                          : 'text-slate-500 uppercase'
                      }
                    >
                      {f.severity}
                    </span>
                    <span
                      className={
                        f.status === 'verified'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : f.status === 'verification_failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-500'
                      }
                    >
                      {f.status}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {f.title}
                  </div>
                  <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                    {repoName(f.repositoryId)} · Confidence {(f.confidence * 100).toFixed(0)}%
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {selected ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    {selected.isHypothesis ? (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <HelpCircle className="w-3.5 h-3.5" /> Hypothesis (Needs Review)
                      </span>
                    ) : selected.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified Fixed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                        <ShieldAlert className="w-3.5 h-3.5" /> Confirmed {selected.severity}
                      </span>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500">{selected.ruleId}</span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                    {selected.title}
                  </h2>
                </div>
                {['missing_backend_authorization', 'conflicting_database_policies', 'privilege_escalation'].includes(
                  selected.category
                ) && (
                  <button
                    onClick={() => handleGenerateRepair(selected.id)}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    {generating ? 'Generating...' : 'Generate Repair Patch'}
                  </button>
                )}
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Root Cause</div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selected.rootCause}
                  </p>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Cross-Layer Explanation</div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selected.explanation}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-[#D8E2EC] dark:border-[#1A2638] pt-4">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">Potential Impact</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {selected.potentialImpact}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">Recommended Remediation</div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {selected.recommendedRemediation}
                    </p>
                  </div>
                </div>
              </div>

              {/* Code Evidence */}
              <div className="border-t border-[#D8E2EC] dark:border-[#1A2638] pt-5 space-y-4">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Supporting Code Evidence ({selected.evidence?.length || 0})
                </div>
                {(selected.evidence || []).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg overflow-hidden border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white dark:bg-[#070B12]"
                  >
                    <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#0B111B] border-b border-[#D8E2EC] dark:border-[#1E2B3E] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-teal-700 dark:text-teal-400">
                        {ev.filePath}:{ev.startLine}-{ev.endLine} ({ev.symbolName})
                      </span>
                      <span className="text-slate-500">
                        {ev.layer} · {ev.retrievalSource} · {(ev.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      <p className="text-xs text-slate-600 dark:text-slate-400">{ev.explanation}</p>
                      <pre className="p-3 rounded-md bg-slate-900 dark:bg-[#04070B] text-[11px] font-mono overflow-x-auto text-slate-200">
                        {ev.snippet}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              No finding selected.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
