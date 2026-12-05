import React, { useEffect, useState } from 'react';
import {
  Play,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wrench,
  ArrowRight,
  SearchCode,
  ListChecks,
} from 'lucide-react';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
import type {
  Investigation,
  InvestigationStep,
  Repository,
  ToolExecution,
} from '../../shared/types';

interface InvestigationsViewProps {
  repositories: Repository[];
  selectedRepoId: string;
  onSelectRepo: (id: string) => void;
  investigations: Investigation[];
  activeInvestigationId: string | null;
  onSelectInvestigation: (id: string) => void;
  onInvestigationCreated: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

export const InvestigationsView: React.FC<InvestigationsViewProps> = ({
  repositories,
  selectedRepoId,
  onSelectRepo,
  investigations,
  activeInvestigationId,
  onSelectInvestigation,
  onInvestigationCreated,
  onNavigate,
}) => {
  const [objective, setObjective] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    investigation: Investigation;
    steps: InvestigationStep[];
    tools: ToolExecution[];
  } | null>(null);
  const [expandedToolId, setExpandedToolId] = useState<string | null>(null);

  const loadDetail = async (id: string) => {
    try {
      const d = await api.getInvestigationDetails(id);
      setDetail(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (activeInvestigationId) {
      loadDetail(activeInvestigationId);
    } else if (investigations.length > 0) {
      onSelectInvestigation(investigations[0].id);
    }
  }, [activeInvestigationId, investigations]);

  const handleRunInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepoId) return;
    setRunning(true);
    setError(null);
    try {
      const created = await api.startInvestigation(selectedRepoId, objective.trim() || undefined);
      if (created?.investigation?.id) {
        setDetail(created);
        onSelectInvestigation(created.investigation.id);
      }
      setObjective('');
      await onInvestigationCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
          <SearchCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              Investigations
            </h1>
            <HelpTip
              title="Investigations"
              description="Select a repository and click Start Investigation. RASTREA inspects routes, roles, UI checks, and database rules step by step and records every check."
            />
          </div>
          <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
            Run automated permission audits on any repository.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Launch Form */}
      <form
        onSubmit={handleRunInvestigation}
        className="p-3.5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center"
      >
        <select
          value={selectedRepoId}
          onChange={(e) => onSelectRepo(e.target.value)}
          className="px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 lg:w-64"
        >
          {repositories.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Audit objective (optional — defaults to full cross-layer authorization scan)"
          className="flex-1 px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
        />
        <button
          type="submit"
          disabled={running || !selectedRepoId}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Running Audit...' : 'Start Investigation'}
        </button>
      </form>

      {/* Master-Detail Workspace Container */}
      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        {/* Session List */}
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] bg-[#F7FAFB] dark:bg-[#132333]/65">
            Audit History ({investigations.length})
          </div>
          {investigations.length === 0 ? (
            <div className="p-6 text-xs text-[#5C7688] dark:text-[#89A4B8]">
              No investigations recorded yet. Start one above to inspect trace steps and tool calls.
            </div>
          ) : (
            <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {investigations.map((inv) => {
                const isSelected = inv.id === detail?.investigation?.id;
                return (
                  <button
                    key={inv.id}
                    onClick={() => onSelectInvestigation(inv.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-teal-500/10 dark:bg-teal-400/10 border-l-2 border-l-teal-700 dark:border-l-teal-400'
                        : 'hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] truncate">
                        {inv.title}
                      </span>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          inv.status === 'awaiting_approval'
                            ? 'text-amber-600 dark:text-amber-400'
                            : inv.status === 'failed'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#7E99AD] flex flex-wrap gap-1.5">
                      <span>{inv.agentModel}</span>
                      <span>·</span>
                      <span>{inv.sieMode}</span>
                      {inv.durationMs != null && (
                        <>
                          <span>·</span>
                          <span>{inv.durationMs}ms</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Execution Trace Detail */}
        <div className="lg:col-span-8 p-5 space-y-6">
          {detail?.investigation ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#D3E0E6] dark:border-[#1D3244]">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0B1722] dark:text-white">
                    {detail.investigation.title}
                  </h2>
                  <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-1 leading-relaxed">
                    {detail.investigation.objective}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onNavigate('findings')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Findings <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onNavigate('repairs')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Review Repairs <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {detail.investigation.errorMessage && (
                <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                  Error: {detail.investigation.errorMessage}
                </div>
              )}

              {/* Execution Steps */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  <ListChecks className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Execution Plan
                </div>
                <div className="border border-[#D3E0E6] dark:border-[#1D3244] rounded-md divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                  {detail.steps.map((step) => (
                    <div key={step.id} className="px-4 py-3 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2.5">
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                        ) : step.status === 'failed' ? (
                          <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                            {step.stepOrder}. {step.title}
                          </div>
                          <div className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5 leading-relaxed">
                            {step.reasoning || step.description}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-[#5C7688] dark:text-[#7E99AD] shrink-0">
                        {step.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tool Invocations */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  <Wrench className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Tool Executions ({detail.tools.length})
                </div>
                <div className="border border-[#D3E0E6] dark:border-[#1D3244] rounded-md divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                  {detail.tools.map((tool) => {
                    const isOpen = expandedToolId === tool.id;
                    return (
                      <div key={tool.id} className="px-4 py-3 text-xs">
                        <button
                          onClick={() => setExpandedToolId(isOpen ? null : tool.id)}
                          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Wrench className="w-3.5 h-3.5 text-[#6A8396] shrink-0" />
                            <span className="font-mono font-medium text-[#0B1722] dark:text-[#EFF6F8]">
                              {tool.toolName}
                            </span>
                            <span className="text-[#5C7688] dark:text-[#89A4B8] truncate">
                              — {tool.resultSummary}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                            <span
                              className={
                                tool.status === 'success'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }
                            >
                              {tool.status}
                            </span>
                            <span className="text-[#5C7688] dark:text-[#7E99AD]">{tool.durationMs}ms</span>
                          </div>
                        </button>
                        {isOpen && (
                          <div className="mt-3 space-y-2 pl-5">
                            <div className="text-[11px] font-mono text-[#5C7688] dark:text-[#89A4B8]">
                              Args: {tool.argumentsJson}
                            </div>
                            <pre className="p-3 rounded-md bg-[#060E16] border border-[#1D3244] text-xs leading-5 font-mono overflow-x-auto max-h-60 text-[#DCE9F0]">
                              {tool.resultJson}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <SearchCode className="w-4 h-4 text-[#5C7688]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                Select an investigation or click Start Investigation above.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
