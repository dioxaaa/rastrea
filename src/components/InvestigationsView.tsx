import React, { useEffect, useState } from 'react';
import { Play, CheckCircle2, Clock, AlertTriangle, Wrench, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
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
      setDetail(created);
      onSelectInvestigation(created.investigation.id);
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
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Agentic Investigation Workspace
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Multi-step autonomous auditing using controlled security tools, Superlinked SIE retrieval, and deterministic graph verification.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Launch Investigation Bar */}
      <form
        onSubmit={handleRunInvestigation}
        className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center"
      >
        <select
          value={selectedRepoId}
          onChange={(e) => onSelectRepo(e.target.value)}
          className="px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 lg:w-72"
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
          placeholder="Investigation objective (optional, defaults to full cross-layer audit)"
          className="flex-1 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
        />
        <button
          type="submit"
          disabled={running || !selectedRepoId}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Investigating...' : 'Run Agent Investigation'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* History list */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg divide-y divide-[#DCE4EC] dark:divide-[#1B2638] self-start">
          <div className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Investigations ({investigations.length})
          </div>
          {investigations.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              No investigations executed yet. Launch one above to inspect agent reasoning and tool calls.
            </div>
          ) : (
            investigations.map((inv) => (
              <button
                key={inv.id}
                onClick={() => onSelectInvestigation(inv.id)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  inv.id === detail?.investigation.id
                    ? 'bg-teal-50/80 dark:bg-teal-950/35'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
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
                <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 flex flex-wrap gap-2">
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
            ))
          )}
        </div>

        {/* Execution Plan & Tool Calls */}
        <div className="lg:col-span-8 space-y-6">
          {detail ? (
            <>
              <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {detail.investigation.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {detail.investigation.objective}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onNavigate('findings')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Findings <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onNavigate('repairs')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
                    >
                      Review Approvals <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {detail.investigation.errorMessage && (
                  <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                    Agent Error: {detail.investigation.errorMessage}
                  </div>
                )}

                {/* Execution Plan Timeline */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Execution Plan Steps
                  </div>
                  <div className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638] border border-[#DCE4EC] dark:border-[#1B2638] rounded-md">
                    {detail.steps.map((step) => (
                      <div key={step.id} className="p-3 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-2.5">
                          {step.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                          ) : step.status === 'failed' ? (
                            <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                          )}
                          <div>
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {step.stepOrder}. {step.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {step.reasoning || step.description}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {step.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Tool Execution Log */}
              <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#DCE4EC] dark:border-[#1B2638] text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Controlled Tool Executions ({detail.tools.length})
                </div>
                <div className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638]">
                  {detail.tools.map((tool) => {
                    const isOpen = expandedToolId === tool.id;
                    return (
                      <div key={tool.id} className="p-3.5 text-xs">
                        <button
                          onClick={() => setExpandedToolId(isOpen ? null : tool.id)}
                          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Wrench className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                            <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                              {tool.toolName}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 truncate">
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
                            <span className="text-slate-500">{tool.durationMs}ms</span>
                          </div>
                        </button>
                        {isOpen && (
                          <div className="mt-3 space-y-2">
                            <div className="text-[11px] font-mono text-slate-500">
                              Args: {tool.argumentsJson}
                            </div>
                            <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#080D14] border border-[#DCE4EC] dark:border-[#1B2638] text-[11px] font-mono overflow-x-auto max-h-60 text-slate-700 dark:text-slate-300">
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
            <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-8 text-center text-sm text-slate-500">
              Select an investigation or click "Run Agent Investigation" to begin.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
