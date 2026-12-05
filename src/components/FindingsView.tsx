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
        <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              Findings
            </h1>
            <HelpTip
              title="Findings"
              description="Lists every permission gap discovered in your code. Click a finding to read what went wrong, inspect the code evidence, and generate a safe repair plan."
            />
          </div>
          <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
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
      <div className="flex flex-wrap gap-2.5 items-center p-3 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824]">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search findings..."
          className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] w-56 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
        />
        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
          className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
          className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        <div className="lg:col-span-5 flex flex-col">
          <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] bg-[#F7FAFB] dark:bg-[#132333]/65">
            Findings ({filtered.length})
          </div>
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                No findings match your filters. Run an investigation to scan a repository.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {filtered.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setSelectedId(f.id);
                    onSelectFinding?.(f.id);
                  }}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    selected?.id === f.id
                      ? 'bg-teal-500/10 dark:bg-teal-400/10 border-l-2 border-l-teal-700 dark:border-l-teal-400'
                      : 'hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span
                      className={`inline-flex items-center gap-1 uppercase ${
                        f.severity === 'critical'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : f.severity === 'high'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-[#5C7688] dark:text-[#89A4B8]'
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
                          : 'text-[#5C7688] dark:text-[#89A4B8]'
                      }
                    >
                      {f.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    {f.title}
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#7E99AD]">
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
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#D3E0E6] dark:border-[#1D3244]">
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
                    <span className="text-[#89A4B8] dark:text-[#5C7688]">·</span>
                    <span className="text-[#5C7688] dark:text-[#89A4B8]">{selected.ruleId}</span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    {selected.title}
                  </h2>
                </div>
                {['missing_backend_authorization', 'conflicting_database_policies', 'privilege_escalation'].includes(
                  selected.category
                ) && (
                  <button
                    onClick={() => handleGenerateRepair(selected.id)}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    {generating ? 'Generating...' : 'Generate Repair Patch'}
                  </button>
                )}
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    <AlertCircle className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
                    Root Cause
                  </div>
                  <p className="mt-1 text-[#486274] dark:text-[#B9CBD6] leading-relaxed">
                    {selected.rootCause}
                  </p>
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    <GitBranch className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
                    Cross-Layer Explanation
                  </div>
                  <p className="mt-1 text-[#486274] dark:text-[#B9CBD6] leading-relaxed">
                    {selected.explanation}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-[#D3E0E6] dark:border-[#1D3244] pt-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                      <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
                      Potential Impact
                    </div>
                    <p className="mt-1 text-[#486274] dark:text-[#89A4B8] leading-relaxed">
                      {selected.potentialImpact}
                    </p>
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                      <Lightbulb className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      Recommended Remediation
                    </div>
                    <p className="mt-1 text-[#486274] dark:text-[#89A4B8] leading-relaxed">
                      {selected.recommendedRemediation}
                    </p>
                  </div>
                </div>
              </div>

              {/* Code Evidence */}
              <div className="border-t border-[#D3E0E6] dark:border-[#1D3244] pt-4 space-y-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  <FileCode2 className="w-3.5 h-3.5 text-[#5C7688] dark:text-[#89A4B8]" />
                  Supporting Code Evidence ({selected.evidence?.length || 0})
                </div>
                {(selected.evidence || []).map((ev) => {
                  const LayerIcon = LAYER_ICON[ev.layer] || FileCode2;
                  return (
                    <div
                      key={ev.id}
                      className="rounded-md overflow-hidden border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#08111A]"
                    >
                      <div className="px-3.5 py-2 bg-[#EBF2F5] dark:bg-[#132333] border-b border-[#D3E0E6] dark:border-[#1D3244] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400">
                          <LayerIcon className="w-3.5 h-3.5 shrink-0" />
                          {ev.filePath}:{ev.startLine}-{ev.endLine} ({ev.symbolName})
                        </span>
                        <span className="text-[#5C7688] dark:text-[#89A4B8]">
                          {ev.layer} · {ev.retrievalSource} · {(ev.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="p-3.5 space-y-2">
                        <p className="text-xs text-[#486274] dark:text-[#89A4B8]">{ev.explanation}</p>
                        <pre className="p-3 rounded-md bg-[#060E16] border border-[#1D3244] text-xs leading-5 font-mono overflow-x-auto text-[#DCE9F0]">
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
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-4 h-4 text-[#5C7688] dark:text-[#89A4B8]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                Select a finding from the list to inspect evidence and remediation.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
