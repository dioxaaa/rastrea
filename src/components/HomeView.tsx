import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clipboard,
  Code2,
  Database,
  ExternalLink,
  FolderGit2,
  Layers,
  LockKeyhole,
  SearchCheck,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, type MCPClientConfig } from '../lib/api';

type AgentOption = 'claude' | 'vscode' | 'local' | 'hosted';

interface HomeViewProps {
  onNavigate: (tab: 'home' | 'overview' | 'repositories' | 'investigations' | 'settings') => void;
}

const AGENT_OPTIONS: Array<{ id: AgentOption; label: string }> = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'local', label: 'Other local agents' },
  { id: 'hosted', label: 'ChatGPT / Devin' },
];

const STEPS = [
  {
    number: '01',
    title: 'Install RASTREA',
    detail: 'Clone the repository and install its Python dependencies.',
    command: 'python -m pip install -r requirements.txt',
  },
  {
    number: '02',
    title: 'Add the local MCP server',
    detail: 'Choose your agent below, copy its configuration, and add it to that client.',
    command: null,
  },
  {
    number: '03',
    title: 'Ask about your audit data',
    detail: 'Try “Show me the open authorization findings in RASTREA.”',
    command: null,
  },
];

function getAgentSnippet(
  agent: AgentOption,
  config: MCPClientConfig | null,
): string {
  if (!config || agent === 'hosted') return '';
  const command = config.command;
  const args = config.args;

  if (agent === 'claude') {
    return JSON.stringify(
      { mcpServers: { rastrea: { command, args } } },
      null,
      2,
    );
  }
  if (agent === 'vscode') {
    return JSON.stringify(
      { servers: { rastrea: { type: 'stdio', command, args } } },
      null,
      2,
    );
  }
  return JSON.stringify({ command, args }, null, 2);
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate }) => {
  const [selectedAgent, setSelectedAgent] = useState<AgentOption>('claude');
  const [clientConfig, setClientConfig] = useState<MCPClientConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    let active = true;
    api.getMcpClientConfig().then(
      (config) => {
        if (active) setClientConfig(config);
      },
      (error: unknown) => {
        if (active) {
          setConfigError(
            error instanceof Error ? error.message : 'Could not load the local MCP setup.',
          );
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const snippet = useMemo(
    () => getAgentSnippet(selectedAgent, clientConfig),
    [selectedAgent, clientConfig],
  );

  const copyConfiguration = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1800);
    } catch {
      setCopyState('error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F9] text-[#0B1722] dark:bg-[#07121B] dark:text-[#EFF6F8]">
      <header className="sticky top-0 z-30 border-b border-[#D3E0E6] bg-white/95 backdrop-blur dark:border-[#1D3244] dark:bg-[#0D1824]/95">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label="RASTREA home"
            className="flex h-14 w-40 shrink-0 items-center justify-start"
          >
            <img
              src="/assets/aistudio/Rastrea_logo_321bd3b7.png"
              alt="RASTREA — Autonomous Authorization Intelligence"
              className="h-full w-full object-contain"
              draggable={false}
            />
          </button>
          <nav className="flex items-center gap-2">
            <a
              href="#agent-setup"
              className="hidden rounded-md px-3 py-2 text-xs font-medium text-[#486274] hover:bg-[#F3F6F6] dark:text-[#B4C8D6] dark:hover:bg-[#132333] sm:inline-flex"
            >
              MCP setup
            </a>
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 sm:px-4 sm:text-sm"
            >
              Open dashboard
              <ArrowRight className="h-4 w-4" />
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-8">
      <section className="relative overflow-hidden rounded-xl border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824]">
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-br from-teal-500/[0.08] via-transparent to-amber-400/[0.06]" />
        <div className="relative grid gap-6 px-5 py-7 sm:px-8 sm:py-9 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)] lg:items-end">
          <div className="max-w-3xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-700/15 dark:border-teal-300/20 bg-teal-700/[0.06] dark:bg-teal-300/[0.07] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-teal-800 dark:text-teal-200">
              <Sparkles className="h-3.5 w-3.5" />
              Authorization intelligence
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0B1722] dark:text-[#EFF6F8] sm:text-4xl">
              Find the gaps between your app’s access rules.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#486274] dark:text-[#9BB3C4] sm:text-base">
              RASTREA maps authorization across UI guards, APIs, roles, and database policies—then
              helps you investigate findings and verify proposed fixes safely.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800"
              >
                Open dashboard
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('repositories')}
                className="inline-flex items-center gap-2 rounded-md border border-[#D3E0E6] dark:border-[#1D3244] px-4 py-2.5 text-sm font-medium text-[#0B1722] dark:text-[#DCE9F0] transition-colors hover:bg-[#F7FAFB] dark:hover:bg-[#132333]"
              >
                <FolderGit2 className="h-4 w-4" />
                Add a repository
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { label: 'Layers checked', value: '5', icon: Layers },
              { label: 'Analysis', value: 'AST + SQL', icon: SearchCheck },
              { label: 'Fixes', value: 'Human-gated', icon: ShieldCheck },
            ].map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="min-w-0 rounded-lg border border-[#D3E0E6]/80 dark:border-[#1D3244] bg-white/70 dark:bg-[#101E2B]/80 p-3"
              >
                <Icon className="mb-2 h-4 w-4 text-teal-700 dark:text-teal-300" />
                <div className="truncate text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  {value}
                </div>
                <div className="mt-0.5 text-[10px] leading-4 text-[#5C7688] dark:text-[#89A4B8] sm:text-[11px]">
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          {
            number: '01',
            title: 'Connect code',
            detail: 'Index a repository or start with one of the built-in demo projects.',
            icon: FolderGit2,
            action: 'repositories' as const,
          },
          {
            number: '02',
            title: 'Investigate authorization',
            detail: 'Trace access checks from the interface through APIs and database policies.',
            icon: SearchCheck,
            action: 'investigations' as const,
          },
          {
            number: '03',
            title: 'Review and verify',
            detail: 'Approve changes explicitly and test them in an isolated workspace.',
            icon: ShieldCheck,
            action: 'overview' as const,
          },
        ].map(({ number, title, detail, icon: Icon, action }) => (
          <button
            key={number}
            type="button"
            onClick={() => onNavigate(action)}
            className="group rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-4 text-left transition-colors hover:border-teal-700/40 dark:hover:border-teal-300/35"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-[#7D8D67] dark:text-[#A5AC75]">{number}</span>
              <Icon className="h-4 w-4 text-teal-700 dark:text-teal-300" />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">{title}</h2>
            <p className="mt-1 text-xs leading-5 text-[#5C7688] dark:text-[#89A4B8]">{detail}</p>
          </button>
        ))}
      </section>

      <section
        id="agent-setup"
        className="overflow-hidden rounded-xl border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824]"
      >
        <div className="border-b border-[#D3E0E6] dark:border-[#1D3244] px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-md bg-teal-700/10 dark:bg-teal-300/10 p-2 text-teal-800 dark:text-teal-200">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                Connect RASTREA to an AI agent
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#5C7688] dark:text-[#89A4B8]">
                This local MCP server exposes read-only repository and finding tools over stdio.
              </p>
            </div>
          </div>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="border-b border-[#D3E0E6] dark:border-[#1D3244] p-5 sm:p-6 lg:border-b-0 lg:border-r">
            <ol className="space-y-5">
              {STEPS.map((step) => (
                <li key={step.number} className="relative flex gap-3">
                  <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#D3E0E6] dark:border-[#2B3C49] bg-[#F7FAFB] dark:bg-[#132333] font-mono text-xs font-medium text-teal-800 dark:text-teal-200">
                    {step.number}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <h3 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">{step.title}</h3>
                    <p className="mt-1 text-xs leading-5 text-[#5C7688] dark:text-[#89A4B8]">{step.detail}</p>
                    {step.command && (
                      <code className="mt-2 block break-all rounded-md bg-[#F3F6F6] dark:bg-[#08131D] px-2.5 py-2 font-mono text-[11px] text-[#304957] dark:text-[#B4C8D6]">
                        {step.command}
                      </code>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex gap-2 rounded-md border border-amber-600/20 bg-amber-500/[0.06] p-3 text-[11px] leading-5 text-[#665323] dark:text-[#D6C58A]">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              The server runs locally and exposes read-only data. Review your agent’s MCP permissions
              before enabling it.
            </div>
          </div>

          <div className="min-w-0 p-5 sm:p-6">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Choose an AI agent">
              {AGENT_OPTIONS.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedAgent === agent.id}
                  onClick={() => {
                    setSelectedAgent(agent.id);
                    setCopyState('idle');
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    selectedAgent === agent.id
                      ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-[#07121B]'
                      : 'text-[#5C7688] hover:bg-[#F3F6F6] dark:text-[#89A4B8] dark:hover:bg-[#132333]'
                  }`}
                >
                  {agent.label}
                </button>
              ))}
            </div>

            {selectedAgent === 'hosted' ? (
              <div className="mt-4 rounded-lg border border-amber-600/20 bg-amber-500/[0.06] p-4">
                <h3 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  Hosted connectors need a remote server
                </h3>
                <p className="mt-2 text-xs leading-5 text-[#5C7688] dark:text-[#89A4B8]">
                  This setup is local stdio only. Hosted clients such as ChatGPT web or Devin cannot
                  launch a process on your computer. Do not enter a localhost address; remote
                  Streamable HTTP support is not included in this local setup.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                      {selectedAgent === 'claude'
                        ? 'Add to Claude Code'
                        : selectedAgent === 'vscode'
                          ? 'Add to VS Code'
                          : 'Local stdio server config'}
                    </h3>
                    <p className="mt-1 text-[11px] leading-4 text-[#5C7688] dark:text-[#89A4B8]">
                      {selectedAgent === 'claude'
                        ? 'Paste into your project .mcp.json under mcpServers.'
                        : selectedAgent === 'vscode'
                          ? 'Paste into .vscode/mcp.json under servers.'
                          : 'Use this command and args in your agent’s MCP server settings.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyConfiguration}
                    disabled={!snippet}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#D3E0E6] dark:border-[#2B3C49] px-2.5 py-1.5 text-[11px] font-medium text-[#304957] transition-colors hover:bg-[#F3F6F6] disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#DCE9F0] dark:hover:bg-[#132333]"
                  >
                    {copyState === 'copied' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Clipboard className="h-3.5 w-3.5" />
                    )}
                    {copyState === 'copied' ? 'Copied' : 'Copy config'}
                  </button>
                </div>
                {configError ? (
                  <p role="alert" className="mt-4 rounded-md border border-red-500/25 bg-red-500/[0.06] p-3 text-xs text-red-700 dark:text-red-300">
                    {configError}
                  </p>
                ) : (
                  <pre className="mt-3 max-h-56 overflow-auto rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F3F6F6] dark:bg-[#08131D] p-3 text-[11px] leading-5 text-[#304957] dark:text-[#B4C8D6]">
                    <code>{snippet || 'Preparing local MCP configuration…'}</code>
                  </pre>
                )}
                {copyState === 'error' && (
                  <p role="alert" className="mt-2 text-[11px] text-red-700 dark:text-red-300">
                    Clipboard access failed. Select and copy the configuration manually.
                  </p>
                )}
              </>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
              <span className="inline-flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5" />
                Local database only
              </span>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1 hover:text-teal-700 dark:hover:text-teal-300"
              >
                Configure external MCP servers in Settings
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </section>
      </main>
      <footer className="border-t border-[#D3E0E6] px-4 py-4 dark:border-[#1D3244] sm:px-6">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3 text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
          <span>RASTREA · Authorization Auditor</span>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="inline-flex items-center gap-1 hover:text-teal-700 dark:hover:text-teal-300"
          >
            Go to dashboard
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </footer>
    </div>
  );
};


