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
        <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex items-center justify-center shrink-0 mt-0.5">
          <SearchCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
              Investigations
            </h1>
            <HelpTip
              title="Investigations"
              description="Select a repository and click Start Investigation. RASTREA inspects routes, roles, UI checks, and database rules step by step and records every check."
            />
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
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
        className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center"
      >
        <select
          value={selectedRepoId}
          onChange={(e) => onSelectRepo(e.target.value)}
          className="px-3 py-2 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 lg:w-64"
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
          className="flex-1 px-3 py-2 text-xs rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={running || !selectedRepoId}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Running Audit...' : 'Start Investigation'}
        </button>
      </form>

      {/* Master-Detail Workspace Container */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
        {/* Session List */}
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-50/70 dark:bg-zinc-900/40">
            Audit History ({investigations.length})
          </div>
          {investigations.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              No investigations recorded yet. Start one above to inspect trace steps and tool calls.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {investigations.map((inv) => {
                const isSelected = inv.id === detail?.investigation?.id;
                return (
                  <button
                    key={inv.id}
                    onClick={() => onSelectInvestigation(inv.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-500/10'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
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
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-zinc-500 flex flex-wrap gap-1.5">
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
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                    {detail.investigation.title}
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    {detail.investigation.objective}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => onNavigate('findings')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Findings <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onNavigate('repairs')}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer whitespace-nowrap"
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
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <ListChecks className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Execution Plan
                </div>
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-md divide-y divide-zinc-200 dark:divide-zinc-800">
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
                          <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100">
                            {step.stepOrder}. {step.title}
                          </div>
                          <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                            {step.reasoning || step.description}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                        {step.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tool Invocations */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Wrench className="w-3.5 h-3.5 text-zinc-500" />
                  Tool Executions ({detail.tools.length})
                </div>
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-md divide-y divide-zinc-200 dark:divide-zinc-800">
                  {detail.tools.map((tool) => {
                    const isOpen = expandedToolId === tool.id;
                    return (
                      <div key={tool.id} className="px-4 py-3 text-xs">
                        <button
                          onClick={() => setExpandedToolId(isOpen ? null : tool.id)}
                          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Wrench className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            <span className="font-mono font-medium text-zinc-950 dark:text-zinc-100">
                              {tool.toolName}
                            </span>
                            <span className="text-zinc-500 dark:text-zinc-400 truncate">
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
                            <span className="text-zinc-500">{tool.durationMs}ms</span>
                          </div>
                        </button>
                        {isOpen && (
                          <div className="mt-3 space-y-2 pl-5">
                            <div className="text-[11px] font-mono text-zinc-500">
                              Args: {tool.argumentsJson}
                            </div>
                            <pre className="p-3 rounded-md bg-[#0D1017] border border-zinc-800 text-xs leading-5 font-mono overflow-x-auto max-h-60 text-zinc-200">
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
              <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center mx-auto">
                <SearchCode className="w-4 h-4 text-zinc-500" />
              </div>
              <div className="text-xs text-zinc-500">
                Select an investigation or click Start Investigation above.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
