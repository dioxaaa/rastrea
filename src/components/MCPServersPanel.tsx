import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  LoaderCircle,
  Play,
  Plug,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  Unplug,
} from 'lucide-react';
import { api, type MCPServer, type MCPTool } from '../lib/api';

type ServerDraft = {
  name: string;
  transport: 'stdio' | 'streamable_http';
  command: string;
  args: string;
  env: string;
  url: string;
  headers: string;
  trusted: boolean;
};

const EMPTY_DRAFT: ServerDraft = {
  name: '',
  transport: 'stdio',
  command: '',
  args: '',
  env: '',
  url: '',
  headers: '',
  trusted: false,
};

function parseReferences(input: string, label: string): Record<string, string> {
  const entries: Record<string, string> = {};
  for (const [index, rawLine] of input.split('\n').entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    const separator = line.indexOf('=');
    if (separator <= 0 || separator === line.length - 1) {
      throw new Error(`${label} line ${index + 1} must be NAME=ENVIRONMENT_VARIABLE.`);
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (Object.prototype.hasOwnProperty.call(entries, key)) {
      throw new Error(`${label} contains a duplicate name: ${key}.`);
    }
    entries[key] = value;
  }
  return entries;
}

function ToolCard({
  server,
  tool,
  busy,
  argumentText,
  result,
  pending,
  onToggle,
  onArgumentsChange,
  onRun,
  onApprove,
  onCancelApproval,
}: {
  server: MCPServer;
  tool: MCPTool;
  busy: boolean;
  argumentText: string;
  result: string | null;
  pending: { token: string; error: string; args: Record<string, unknown> } | null;
  onToggle: (enabled: boolean) => void;
  onArgumentsChange: (value: string) => void;
  onRun: () => void;
  onApprove: () => void;
  onCancelApproval: () => void;
}) {
  return (
    <div className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={tool.enabled}
          disabled={server.status !== 'connected' || busy}
          aria-label={`Enable ${tool.name}`}
          onChange={(event) => onToggle(event.target.checked)}
          className="mt-4 h-4 w-4 shrink-0 accent-teal-700"
        />
      <details className="group min-w-0 flex-1 rounded-md border border-[#D3E0E6] bg-white dark:border-[#1D3244] dark:bg-[#0D1824]">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              {tool.title}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] text-[#5C7688] dark:text-[#89A4B8]">
              {tool.name}
            </div>
          </div>
          {tool.requiresApproval ? (
            <span className="shrink-0 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              Approval required
            </span>
          ) : (
            <span className="shrink-0 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              Read-only
            </span>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-[#5C7688] transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-[#D3E0E6] p-3 dark:border-[#1D3244]">
        <p className="text-xs leading-relaxed text-[#486274] dark:text-[#A9BECC]">
          {tool.description || 'No description provided by this MCP server.'}
        </p>
        <details>
          <summary className="cursor-pointer text-[11px] font-medium text-teal-700 dark:text-teal-400">
            View input schema
          </summary>
          <pre className="mt-2 max-h-40 overflow-auto rounded bg-[#F7FAFB] p-2 text-[10px] text-[#486274] dark:bg-[#08111A] dark:text-[#A9BECC]">
            {JSON.stringify(tool.inputSchema, null, 2)}
          </pre>
        </details>
        {tool.enabled && server.status === 'connected' && (
          <div className="space-y-2 border-t border-[#D3E0E6] pt-3 dark:border-[#1D3244]">
            <label className="block text-[11px] font-medium text-[#486274] dark:text-[#A9BECC]">
              Test arguments (JSON object)
              <textarea
                value={argumentText}
                onChange={(event) => onArgumentsChange(event.target.value)}
                rows={3}
                spellCheck={false}
                className="mt-1.5 w-full resize-y rounded-md border border-[#D3E0E6] bg-[#F7FAFB] p-2 font-mono text-[11px] text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                placeholder="{}"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onRun}
                disabled={busy || !tool.enabled}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
              >
                {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Run tool
              </button>
              {pending && (
                <>
                  <button
                    type="button"
                    onClick={onApprove}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-200"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Approve once &amp; run
                  </button>
                  <button
                    type="button"
                    onClick={onCancelApproval}
                    className="rounded-md px-2 py-1.5 text-xs text-[#5C7688] hover:bg-[#F7FAFB] dark:text-[#89A4B8] dark:hover:bg-[#132333]"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
            {pending && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                <div className="font-semibold">Review before approving</div>
                <p className="mt-1">{pending.error}</p>
                <pre className="mt-2 max-h-32 overflow-auto rounded bg-black/5 p-2 font-mono dark:bg-black/20">
                  {JSON.stringify(pending.args, null, 2)}
                </pre>
              </div>
            )}
            {result && (
              <pre className="max-h-48 overflow-auto rounded-md border border-[#D3E0E6] bg-[#F7FAFB] p-2 text-[10px] text-[#486274] dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#DCE9F0]">
                {result}
              </pre>
            )}
          </div>
        )}
        </div>
      </details>
    </div>
  );
}

export const MCPServersPanel: React.FC = () => {
  const [servers, setServers] = useState<MCPServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<ServerDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [argumentText, setArgumentText] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<
    Record<string, { token: string; error: string; args: Record<string, unknown> }>
  >({});

  const refresh = async () => {
    const items = await api.listMcpServers();
    setServers(items);
  };

  useEffect(() => {
    let active = true;
    api.listMcpServers()
      .then((items) => {
        if (active) setServers(items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const perform = async (key: string, action: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
      await refresh();
      if (success) setNotice(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      try {
        await refresh();
      } catch {
        // Keep the action error visible; a refresh failure must not hide it.
      }
    } finally {
      setBusy(null);
    }
  };

  const submitServer = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const base = {
        name: draft.name.trim(),
        transport: draft.transport,
        trusted: draft.trusted,
      };
      const serverInput = draft.transport === 'stdio'
        ? {
            ...base,
            command: draft.command.trim(),
            args: draft.args.split('\n').map((arg) => arg.trim()).filter(Boolean),
            env: parseReferences(draft.env, 'Environment references'),
          }
        : {
            ...base,
            url: draft.url.trim(),
            headers: parseReferences(draft.headers, 'HTTP header references'),
          };
      setBusy('add');
      await api.addMcpServer(serverInput);
      await refresh();
      setDraft(EMPTY_DRAFT);
      setShowForm(false);
      setNotice('MCP server added. Test the connection to discover its tools.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const callTool = async (
    server: MCPServer,
    tool: MCPTool,
    approvalToken?: string,
    approvedArguments?: Record<string, unknown>
  ) => {
    const key = `${server.id}:${tool.name}`;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const parsed = approvedArguments ?? JSON.parse(argumentText[key] || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Tool arguments must be a JSON object.');
      }
      const args = parsed as Record<string, unknown>;
      const response = await api.callMcpTool(server.id, tool.name, args, approvalToken);
      if (response.approvalRequired) {
        setPending((current) => ({
          ...current,
          [key]: { token: response.approvalToken, error: response.error, args },
        }));
      } else {
        setPending((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        setResults((current) => ({
          ...current,
          [key]: JSON.stringify(response.structuredContent ?? response.content, null, 2),
        }));
        if (response.isError) setError('The MCP tool reported an error. Inspect its result for details.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-lg border border-[#D3E0E6] bg-white dark:border-[#1D3244] dark:bg-[#0D1824]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D3E0E6] bg-[#F7FAFB] px-4 py-3 dark:border-[#1D3244] dark:bg-[#132333]/65">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#D3E0E6] bg-white dark:border-[#1D3244] dark:bg-[#0D1824]">
            <Server className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#0B1722] dark:text-[#EFF6F8]">MCP Servers</h2>
            <p className="mt-0.5 text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
              Connect trusted tools while keeping credentials on this backend.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm((value) => !value);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add server
        </button>
      </div>

      <div className="space-y-4 p-4">
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {showForm && (
          <form onSubmit={submitServer} className="space-y-4 rounded-md border border-teal-700/20 bg-teal-500/[0.03] p-4 dark:border-teal-400/20">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC]">
                Server name
                <input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  maxLength={80}
                  required
                  className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                  placeholder="Issue tracker"
                />
              </label>
              <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC]">
                Transport
                <select
                  value={draft.transport}
                  onChange={(event) =>
                    setDraft({ ...draft, transport: event.target.value as ServerDraft['transport'] })
                  }
                  className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                >
                  <option value="stdio">Local stdio process</option>
                  <option value="streamable_http">Streamable HTTP</option>
                </select>
              </label>
            </div>

            {draft.transport === 'stdio' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC]">
                  Executable
                  <input
                    value={draft.command}
                    onChange={(event) => setDraft({ ...draft, command: event.target.value })}
                    required
                    className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 font-mono text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                    placeholder="uvx"
                  />
                </label>
                <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC]">
                  Arguments (one per line; no shell is used)
                  <textarea
                    value={draft.args}
                    onChange={(event) => setDraft({ ...draft, args: event.target.value })}
                    rows={3}
                    className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 font-mono text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                    placeholder={'--from\npackage-name'}
                  />
                </label>
                <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC] sm:col-span-2">
                  Environment references (optional; target name = backend variable name)
                  <textarea
                    value={draft.env}
                    onChange={(event) => setDraft({ ...draft, env: event.target.value })}
                    rows={2}
                    className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 font-mono text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                    placeholder="GITHUB_TOKEN=MCP_GITHUB_TOKEN"
                  />
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC] sm:col-span-2">
                  Streamable HTTP endpoint
                  <input
                    type="url"
                    value={draft.url}
                    onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                    required
                    className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 font-mono text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                    placeholder="https://mcp.example.com/mcp"
                  />
                </label>
                <label className="text-xs font-medium text-[#486274] dark:text-[#A9BECC] sm:col-span-2">
                  HTTP header references (optional; header name = backend variable name)
                  <textarea
                    value={draft.headers}
                    onChange={(event) => setDraft({ ...draft, headers: event.target.value })}
                    rows={2}
                    className="mt-1.5 w-full rounded-md border border-[#D3E0E6] bg-white px-3 py-2 font-mono text-xs text-[#0B1722] outline-none focus:border-teal-600 dark:border-[#1D3244] dark:bg-[#08111A] dark:text-[#EFF6F8]"
                    placeholder="Authorization=MCP_GITHUB_TOKEN"
                  />
                </label>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
              <input
                type="checkbox"
                checked={draft.trusted}
                onChange={(event) => setDraft({ ...draft, trusted: event.target.checked })}
                className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
              />
              <span>
                I trust this server. A stdio server runs as my Rastrea user; only the listed environment references are passed to it.
              </span>
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setDraft(EMPTY_DRAFT);
                }}
                className="rounded-md border border-[#D3E0E6] px-3 py-2 text-xs text-[#486274] hover:bg-[#F7FAFB] dark:border-[#1D3244] dark:text-[#A9BECC] dark:hover:bg-[#132333]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy === 'add' || !draft.trusted}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {busy === 'add' && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                Save server
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-[#5C7688] dark:text-[#89A4B8]">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Loading MCP servers…
          </div>
        ) : servers.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#D3E0E6] px-4 py-8 text-center dark:border-[#1D3244]">
            <Server className="mx-auto h-6 w-6 text-[#89A4B8]" />
            <p className="mt-2 text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8]">No MCP servers configured</p>
            <p className="mt-1 text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
              Add a trusted stdio or Streamable HTTP server to extend investigation tools.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {servers.map((server) => (
              <article key={server.id} className="overflow-hidden rounded-md border border-[#D3E0E6] dark:border-[#1D3244]">
                <div className="flex flex-wrap items-center gap-3 p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F7FAFB] dark:bg-[#132333]">
                    <Server className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">{server.name}</h3>
                      <span className="rounded border border-[#D3E0E6] px-1.5 py-0.5 text-[10px] text-[#5C7688] dark:border-[#1D3244] dark:text-[#89A4B8]">
                        {server.transport === 'stdio' ? 'stdio' : 'Streamable HTTP'}
                      </span>
                      <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                        server.status === 'connected'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : server.status === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : server.status === 'connecting'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#5C7688] dark:text-[#89A4B8]'
                      }`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${
                          server.status === 'connected' ? 'bg-emerald-500' :
                          server.status === 'error' ? 'bg-red-500' :
                          server.status === 'connecting' ? 'bg-amber-500' : 'bg-[#89A4B8]'
                        }`} />
                        {server.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-[#5C7688] dark:text-[#89A4B8]">
                      {server.tools.length} discovered tool{server.tools.length === 1 ? '' : 's'}
                      {server.lastConnectedAt ? ` · Last connected ${new Date(server.lastConnectedAt).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#486274] dark:text-[#A9BECC]">
                    <input
                      type="checkbox"
                      checked={server.enabled}
                      onChange={(event) =>
                        perform(`enabled:${server.id}`, () =>
                          api.setMcpServerEnabled(server.id, event.target.checked)
                        )
                      }
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    Enabled
                  </label>
                  {server.status === 'connected' ? (
                    <button
                      type="button"
                      onClick={() => perform(`disconnect:${server.id}`, () => api.disconnectMcpServer(server.id))}
                      disabled={busy === `disconnect:${server.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D3E0E6] px-2.5 py-1.5 text-[11px] text-[#486274] hover:bg-[#F7FAFB] disabled:opacity-50 dark:border-[#1D3244] dark:text-[#A9BECC] dark:hover:bg-[#132333]"
                    >
                      {busy === `disconnect:${server.id}` ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Unplug className="h-3 w-3" />}
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => perform(`connect:${server.id}`, () => api.connectMcpServer(server.id))}
                      disabled={!server.enabled || busy === `connect:${server.id}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-teal-700/30 bg-teal-700/5 px-2.5 py-1.5 text-[11px] font-medium text-teal-800 hover:bg-teal-700/10 disabled:opacity-50 dark:text-teal-300"
                    >
                      {busy === `connect:${server.id}` ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <Plug className="h-3 w-3" />}
                      Test connection
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${server.name}`}
                    onClick={() => {
                      if (window.confirm(`Remove MCP server "${server.name}"?`)) {
                        perform(`remove:${server.id}`, () => api.removeMcpServer(server.id), 'MCP server removed.');
                      }
                    }}
                    disabled={busy === `remove:${server.id}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#5C7688] hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50 dark:text-[#89A4B8] dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {server.lastError && (
                  <div className="border-t border-red-500/20 bg-red-500/5 px-3.5 py-2 text-[11px] text-red-700 dark:text-red-300">
                    {server.lastError}
                  </div>
                )}
                {server.tools.length > 0 && (
                  <div className="space-y-2 border-t border-[#D3E0E6] bg-[#F7FAFB]/70 p-3 dark:border-[#1D3244] dark:bg-[#08111A]/50">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#5C7688] dark:text-[#89A4B8]">
                      Available tools
                    </div>
                    {server.tools.map((tool) => {
                      const key = `${server.id}:${tool.name}`;
                      return (
                        <ToolCard
                          key={key}
                          server={server}
                          tool={tool}
                          busy={busy === key}
                          argumentText={argumentText[key] ?? '{}'}
                          result={results[key] ?? null}
                          pending={pending[key] ?? null}
                          onToggle={(enabled) =>
                            perform(key, () => api.setMcpToolEnabled(server.id, tool.name, enabled))
                          }
                          onArgumentsChange={(value) =>
                            setArgumentText((current) => ({ ...current, [key]: value }))
                          }
                          onRun={() => callTool(server, tool)}
                          onApprove={() =>
                            pending[key] &&
                            callTool(server, tool, pending[key].token, pending[key].args)
                          }
                          onCancelApproval={() =>
                            setPending((current) => {
                              const next = { ...current };
                              delete next[key];
                              return next;
                            })
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        <p className="border-t border-[#D3E0E6] pt-3 text-[10px] leading-relaxed text-[#5C7688] dark:border-[#1D3244] dark:text-[#89A4B8]">
          MCP configuration stays on the backend. Management is local-only; HTTP endpoints must be HTTPS, except loopback. Review server access and tool approvals carefully.
        </p>
      </div>
    </section>
  );
};
