import type {
  Approval,
  AuditLog,
  AuthorizationEntity,
  AuthorizationRelationship,
  AuthLayer,
  BenchmarkMetrics,
  CodeSymbol,
  Finding,
  FindingsTrendPoint,
  IndexedFile,
  Investigation,
  InvestigationStep,
  OverviewStats,
  RepairPlan,
  Repository,
  RepositoryVersion,
  SemanticSearchHit,
  SIEHealthStatus,
  ToolExecution,
  VerificationRun,
} from '../../shared/types';
import { offlineStore } from './offlineStore';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }
  return data as T;
}

async function withOfflineRead<T>(
  fetcher: () => Promise<T>,
  onSuccess: (val: T) => void,
  fallback: () => T | undefined
): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = fallback();
    if (cached !== undefined) return cached;
  }
  try {
    const val = await fetcher();
    onSuccess(val);
    return val;
  } catch (err) {
    if (err instanceof TypeError) {
      const cached = fallback();
      if (cached !== undefined) return cached;
    }
    throw err;
  }
}

export type OverviewResponse = {
  stats: OverviewStats;
  findingsTrend?: FindingsTrendPoint[];
  sie: SIEHealthStatus;
  backendRuntime?: string;
  superlinkedConfigured?: boolean;
  sieEngine?: string;
  recentLogs: AuditLog[];
  latestBenchmark: BenchmarkMetrics | null;
};

export interface MCPTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
  requiresApproval: boolean;
  enabled: boolean;
}

export interface MCPServer {
  id: string;
  name: string;
  transport: 'stdio' | 'streamable_http';
  enabled: boolean;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  lastError: string | null;
  lastConnectedAt: string | null;
  tools: MCPTool[];
}

export interface MCPClientConfig {
  command: string;
  args: string[];
}

export type MCPServerInput = {
  name: string;
  transport: 'stdio' | 'streamable_http';
  trusted: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
};

export type MCPToolCallResult =
  | { approvalRequired: true; error: string; approvalToken: string }
  | {
      approvalRequired?: false;
      serverId: string;
      toolName: string;
      isError: boolean;
      content: Array<{ type: string; text?: string }>;
      structuredContent: unknown;
      truncated?: boolean;
    };

export const api = {
  getMcpClientConfig: () => request<MCPClientConfig>('/api/mcp/client-config'),

  getOverview: () =>
    withOfflineRead<OverviewResponse>(
      () => request<OverviewResponse>('/api/overview'),
      (val) => offlineStore.update('overview', val),
      () => offlineStore.getSnapshot().overview
    ),

  checkSieHealth: () =>
    request<SIEHealthStatus>('/api/sie/check', { method: 'POST' }),

  syncAllRepositoriesSie: () =>
    request<{
      repositoriesSynced: number;
      vectorsIndexed: number;
      mode: 'live_sie' | 'local_fallback';
      error: string | null;
      sie: SIEHealthStatus;
    }>('/api/sie/sync-all', { method: 'POST' }),

  listMcpServers: () => request<MCPServer[]>('/api/mcp/servers'),

  addMcpServer: (server: MCPServerInput) =>
    request<MCPServer>('/api/mcp/servers', {
      method: 'POST',
      body: JSON.stringify(server),
    }),

  connectMcpServer: (serverId: string) =>
    request<MCPServer>(`/api/mcp/servers/${encodeURIComponent(serverId)}/connect`, {
      method: 'POST',
    }),

  disconnectMcpServer: (serverId: string) =>
    request<MCPServer>(`/api/mcp/servers/${encodeURIComponent(serverId)}/disconnect`, {
      method: 'POST',
    }),

  setMcpServerEnabled: (serverId: string, enabled: boolean) =>
    request<MCPServer>(`/api/mcp/servers/${encodeURIComponent(serverId)}/enabled`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  setMcpToolEnabled: (serverId: string, toolName: string, enabled: boolean) =>
    request<MCPServer>(
      `/api/mcp/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}/enabled`,
      { method: 'POST', body: JSON.stringify({ enabled }) }
    ),

  removeMcpServer: (serverId: string) =>
    request<{ removed: boolean }>(`/api/mcp/servers/${encodeURIComponent(serverId)}`, {
      method: 'DELETE',
    }),

  async callMcpTool(
    serverId: string,
    toolName: string,
    args: Record<string, unknown>,
    approvalToken?: string
  ): Promise<MCPToolCallResult> {
    const response = await fetch(
      `/api/mcp/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}/call`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ arguments: args, approvalToken }),
      }
    );
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (response.status === 409 && data.code === 'MCP_APPROVAL_REQUIRED') {
      return {
        approvalRequired: true,
        error: String(data.error || 'This MCP action requires your approval.'),
        approvalToken: String(data.approvalToken || ''),
      };
    }
    if (!response.ok) {
      throw new Error(String(data.error || `HTTP ${response.status}`));
    }
    return data as MCPToolCallResult;
  },

  listRepositories: async () => {
    const res = await withOfflineRead<Repository[]>(
      () => request<Repository[]>('/api/repositories'),
      (val) => offlineStore.update('repositories', val),
      () => offlineStore.getSnapshot().repositories
    );
    return Array.isArray(res) ? res : [];
  },

  getRepositoryDetails: async (id: string) => {
    const res = await withOfflineRead<{
      repository: Repository;
      versions: RepositoryVersion[];
      files: IndexedFile[];
      symbols: CodeSymbol[];
    }>(
      () => request(`/api/repositories/${id}`),
      (val) => offlineStore.updateNested('repoDetails', id, val),
      () => offlineStore.getSnapshot().repoDetails?.[id]
    );
    return {
      ...res,
      versions: Array.isArray(res?.versions) ? res.versions : [],
      files: Array.isArray(res?.files) ? res.files : [],
      symbols: Array.isArray(res?.symbols) ? res.symbols : [],
    };
  },

  connectGitRepo: (url: string, name?: string) =>
    request<Repository>('/api/repositories/git', {
      method: 'POST',
      body: JSON.stringify({ url, name }),
    }),

  uploadZipRepo: (fileName: string, base64Zip: string) =>
    request<Repository>('/api/repositories/upload', {
      method: 'POST',
      body: JSON.stringify({ fileName, base64Zip }),
    }),

  indexRepository: (id: string) =>
    request<{
      repository: Repository;
      sie: { indexedCount: number; mode: string; error: string | null };
      graphSummary: { entities: number; relationships: number };
    }>(`/api/repositories/${id}/index`, { method: 'POST' }),

  semanticSearch: async (id: string, query: string, layer?: AuthLayer) => {
    try {
      return await request<{
        hits: SemanticSearchHit[];
        mode: 'live_sie' | 'local_fallback';
        sieError: string | null;
      }>(`/api/repositories/${id}/search`, {
        method: 'POST',
        body: JSON.stringify({ query, layer, limit: 8 }),
      });
    } catch {
      const hits = offlineStore.offlineSemanticSearch(id, query, layer);
      if (hits.length > 0) {
        return {
          hits,
          mode: 'local_fallback' as const,
          sieError: 'Offline browser cache search active.',
        };
      }
      throw new Error('Semantic search unavailable offline without cached repository symbols.');
    }
  },

  getGraph: async (id: string) => {
    const res = await withOfflineRead<{
      entities: AuthorizationEntity[];
      relationships: AuthorizationRelationship[];
    }>(
      () => request(`/api/repositories/${id}/graph`),
      (val) => offlineStore.updateNested('graphs', id, val),
      () => offlineStore.getSnapshot().graphs?.[id]
    );
    return {
      entities: Array.isArray(res?.entities) ? res.entities : [],
      relationships: Array.isArray(res?.relationships) ? res.relationships : [],
    };
  },

  buildGraph: async (id: string) => {
    const res = await request<{
      entities: AuthorizationEntity[];
      relationships: AuthorizationRelationship[];
    }>(`/api/repositories/${id}/graph/build`, { method: 'POST' });
    return {
      entities: Array.isArray(res?.entities) ? res.entities : [],
      relationships: Array.isArray(res?.relationships) ? res.relationships : [],
    };
  },

  listInvestigations: async (repositoryId?: string) => {
    const res = await withOfflineRead<Investigation[]>(
      () =>
        request<Investigation[]>(
          repositoryId
            ? `/api/investigations?repositoryId=${encodeURIComponent(repositoryId)}`
            : '/api/investigations'
        ),
      (val) => {
        if (!repositoryId) offlineStore.update('investigations', val);
      },
      () => {
        const all = offlineStore.getSnapshot().investigations;
        if (!Array.isArray(all)) return undefined;
        return repositoryId ? all.filter((i) => i.repositoryId === repositoryId) : all;
      }
    );
    return Array.isArray(res) ? res : [];
  },

  startInvestigation: (repositoryId: string, objective?: string) =>
    request<{
      investigation: Investigation;
      steps: InvestigationStep[];
      tools: ToolExecution[];
    }>('/api/investigations', {
      method: 'POST',
      body: JSON.stringify({ repositoryId, objective }),
    }),

  getInvestigationDetails: (id: string) =>
    withOfflineRead<{
      investigation: Investigation;
      steps: InvestigationStep[];
      tools: ToolExecution[];
    }>(
      () => request(`/api/investigations/${id}`),
      (val) => offlineStore.updateNested('investigationDetails', id, val),
      () => offlineStore.getSnapshot().investigationDetails?.[id]
    ),

  listFindings: async (params?: { repositoryId?: string; severity?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.repositoryId) q.set('repositoryId', params.repositoryId);
    if (params?.severity) q.set('severity', params.severity);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    const isUnfiltered = !params?.repositoryId && !params?.severity && !params?.status;
    const res = await withOfflineRead<Finding[]>(
      () => request<Finding[]>(qs ? `/api/findings?${qs}` : '/api/findings'),
      (val) => {
        if (isUnfiltered) offlineStore.update('findings', val);
      },
      () => {
        const all = offlineStore.getSnapshot().findings;
        if (!Array.isArray(all)) return undefined;
        return all.filter(
          (f) =>
            (!params?.repositoryId || f.repositoryId === params.repositoryId) &&
            (!params?.severity || f.severity === params.severity) &&
            (!params?.status || f.status === params.status)
        );
      }
    );
    return Array.isArray(res) ? res : [];
  },

  generateRepairForFinding: (findingId: string) =>
    request<RepairPlan>(`/api/findings/${findingId}/repair`, { method: 'POST' }),

  listRepairs: async (repositoryId?: string) => {
    const res = await withOfflineRead<RepairPlan[]>(
      () =>
        request<RepairPlan[]>(
          repositoryId ? `/api/repairs?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/repairs'
        ),
      (val) => {
        if (!repositoryId) offlineStore.update('repairs', val);
      },
      () => {
        const all = offlineStore.getSnapshot().repairs;
        if (!Array.isArray(all)) return undefined;
        return repositoryId ? all.filter((r) => r.repositoryId === repositoryId) : all;
      }
    );
    return Array.isArray(res) ? res : [];
  },

  decideApproval: (approvalId: string, decision: 'approved' | 'rejected', comment?: string) =>
    request<Approval>(`/api/approvals/${approvalId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }),

  applyRepair: (repairPlanId: string) =>
    request<{ repairPlan: RepairPlan; verification: VerificationRun }>(
      `/api/repairs/${repairPlanId}/apply`,
      { method: 'POST' }
    ),

  listVerifications: async (repositoryId?: string) => {
    const res = await withOfflineRead<VerificationRun[]>(
      () =>
        request<VerificationRun[]>(
          repositoryId
            ? `/api/verifications?repositoryId=${encodeURIComponent(repositoryId)}`
            : '/api/verifications'
        ),
      (val) => {
        if (!repositoryId) offlineStore.update('verifications', val);
      },
      () => {
        const all = offlineStore.getSnapshot().verifications;
        if (!Array.isArray(all)) return undefined;
        return repositoryId ? all.filter((v) => v.repositoryId === repositoryId) : all;
      }
    );
    return Array.isArray(res) ? res : [];
  },

  rerunVerification: (repairPlanId: string) =>
    request<VerificationRun>(`/api/verifications/${repairPlanId}/run`, { method: 'POST' }),

  listAuditLogs: async (repositoryId?: string) => {
    const res = await withOfflineRead<AuditLog[]>(
      () =>
        request<AuditLog[]>(
          repositoryId ? `/api/audit-logs?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/audit-logs'
        ),
      (val) => {
        if (!repositoryId) offlineStore.update('auditLogs', val);
      },
      () => {
        const all = offlineStore.getSnapshot().auditLogs;
        if (!Array.isArray(all)) return undefined;
        return repositoryId ? all.filter((l) => l.repositoryId === repositoryId) : all;
      }
    );
    return Array.isArray(res) ? res : [];
  },

  probeSafetyAction: (action: string, repositoryId?: string) =>
    request<{ allowed: boolean }>('/api/safety/probe', {
      method: 'POST',
      body: JSON.stringify({ action, repositoryId }),
    }),

  listBenchmarks: async () => {
    const res = await withOfflineRead<BenchmarkMetrics[]>(
      () => request<BenchmarkMetrics[]>('/api/benchmarks'),
      (val) => offlineStore.update('benchmarks', val),
      () => offlineStore.getSnapshot().benchmarks
    );
    return Array.isArray(res) ? res : [];
  },

  runBenchmarkSuite: () =>
    request<BenchmarkMetrics>('/api/benchmarks/run', { method: 'POST' }),

  async downloadOfflineBackup(): Promise<void> {
    let payload: unknown;
    try {
      payload = await request('/api/offline/export');
    } catch {
      payload = offlineStore.getSnapshot();
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rastrea-offline-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
