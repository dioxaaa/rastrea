import React, { useEffect, useMemo, useState } from 'react';
import {
  Wrench,
  ShieldAlert,
  CheckCircle2,
  HelpCircle,
  FileCode2,
  Database,
  Server,
  KeyRound,
  LayoutTemplate,
  FlaskConical,
  AlertCircle,
  GitBranch,
  Lightbulb,
} from 'lucide-react';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
import type { AuthLayer, Finding, Repository } from '../../shared/types';

interface FindingsViewProps {
  findings: Finding[];
  repositories: Repository[];
  selectedFindingId?: string | null;
  onSelectFinding?: (id: string) => void;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

const LAYER_ICON: Record<AuthLayer, React.ComponentType<{ className?: string }>> = {
  frontend: LayoutTemplate,
  backend: Server,
  middleware: KeyRound,
  auth_service: KeyRound,
  database: Database,
  test: FlaskConical,
  config: FileCode2,
};

export const FindingsView: React.FC<FindingsViewProps> = ({
  findings,
  repositories,
  selectedFindingId,
  onSelectFinding,
  onRefresh,
  onNavigate,
}) => {
  const [repoFilter, setRepoFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(selectedFindingId ?? null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedFindingId) {
      setRepoFilter('all');
      setSeverityFilter('all');
      setStatusFilter('all');
      setSearch('');
      setSelectedId(selectedFindingId);
    }
  }, [selectedFindingId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return findings.filter((f) => {
      if (repoFilter !== 'all' && f.repositoryId !== repoFilter) return false;
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (
        q &&
        !f.id.toLowerCase().includes(q) &&
        !f.title.toLowerCase().includes(q) &&
        !f.rootCause.toLowerCase().includes(q) &&
        !f.ruleId.toLowerCase().includes(q)
      ) {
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
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
              Findings
            </h1>
            <HelpTip
              title="Findings"
              description="Lists every permission gap discovered in your code. Click a finding to read what went wrong, inspect the code evidence, and generate a safe repair plan."
            />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Review permission gaps and generate fixes.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Filter Strip */}
      <div className="flex flex-wrap gap-2.5 items-center p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114]">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search findings..."
          className="px-3 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 w-56 focus:outline-none focus:border-blue-500"
        />
        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100"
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
          className="px-3 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100"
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
          className="px-3 py-1.5 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100"
        >
          <option value="all">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="needs_human_review">Needs Human Review</option>
          <option value="repaired">Repaired</option>
          <option value="verified">Verified</option>
          <option value="verification_failed">Verification Failed</option>
        </select>
      </div>

      {/* Master-Detail Split */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
        <div className="lg:col-span-5 flex flex-col">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-50/70 dark:bg-zinc-900/40">
            Findings ({filtered.length})
          </div>
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-4 h-4 text-zinc-500" />
              </div>
              <div className="text-xs text-zinc-500">
                No findings match your filters. Run an investigation to scan a repository.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setSelectedId(f.id);
                    onSelectFinding?.(f.id);
                  }}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected?.id === f.id
                      ? 'bg-blue-50/80 dark:bg-blue-500/10'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span
                      className={`inline-flex items-center gap-1 uppercase ${
                        f.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : f.severity === 'high'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-zinc-500'
                      }`}
                    >
                      {f.severity === 'critical' || f.severity === 'high' ? (
                        <ShieldAlert className="w-3 h-3" />
                      ) : (
                        <HelpCircle className="w-3 h-3" />
                      )}
                      {f.severity}
                    </span>
                    <span
                      className={
                        f.status === 'verified'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : f.status === 'verification_failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-zinc-500'
                      }
                    >
                      {f.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                    {f.title}
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-zinc-500">
                    {repoName(f.repositoryId)} · Confidence {(f.confidence * 100).toFixed(0)}%
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 p-5">
          {selected ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div className="space-y-1">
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
                    <span className="text-zinc-400">·</span>
                    <span className="text-zinc-500">{selected.ruleId}</span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                    {selected.title}
                  </h2>
                </div>
                {['missing_backend_authorization', 'conflicting_database_policies', 'privilege_escalation'].includes(
                  selected.category
                ) && (
                  <button
                    onClick={() => handleGenerateRepair(selected.id)}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    {generating ? 'Generating...' : 'Generate Repair Patch'}
                  </button>
                )}
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                    <AlertCircle className="w-3.5 h-3.5 text-zinc-500" />
                    Root Cause
                  </div>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {selected.rootCause}
                  </p>
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                    <GitBranch className="w-3.5 h-3.5 text-zinc-500" />
                    Cross-Layer Explanation
                  </div>
                  <p className="mt-1 text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {selected.explanation}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                      <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
                      Potential Impact
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {selected.potentialImpact}
                    </p>
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                      <Lightbulb className="w-3.5 h-3.5 text-blue-500" />
                      Recommended Remediation
                    </div>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {selected.recommendedRemediation}
                    </p>
                  </div>
                </div>
              </div>

              {/* Code Evidence */}
              <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <FileCode2 className="w-3.5 h-3.5 text-zinc-500" />
                  Supporting Code Evidence ({selected.evidence?.length || 0})
                </div>
                {(selected.evidence || []).map((ev) => {
                  const LayerIcon = LAYER_ICON[ev.layer] || FileCode2;
                  return (
                    <div
                      key={ev.id}
                      className="rounded-md overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950"
                    >
                      <div className="px-3.5 py-2 bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                          <LayerIcon className="w-3.5 h-3.5 shrink-0" />
                          {ev.filePath}:{ev.startLine}-{ev.endLine} ({ev.symbolName})
                        </span>
                        <span className="text-zinc-500">
                          {ev.layer} · {ev.retrievalSource} · {(ev.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="p-3.5 space-y-2">
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">{ev.explanation}</p>
                        <pre className="p-3 rounded-md bg-[#0D1017] text-xs leading-5 font-mono overflow-x-auto text-zinc-200">
                          {ev.snippet}
                        </pre>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-4 h-4 text-zinc-500" />
              </div>
              <div className="text-xs text-zinc-500">
                Select a finding from the list to inspect evidence and remediation.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
