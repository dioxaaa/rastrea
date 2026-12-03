import type {
  Approval,
  AuditLog,
  AuthorizationEntity,
  AuthorizationRelationship,
  AuthLayer,
  BenchmarkMetrics,
  CodeSymbol,
  Finding,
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

export const api = {
  getOverview: () =>
    request<{
      stats: OverviewStats;
      sie: SIEHealthStatus;
      geminiConfigured: boolean;
      recentLogs: AuditLog[];
      latestBenchmark: BenchmarkMetrics | null;
    }>('/api/overview'),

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

  listRepositories: () => request<Repository[]>('/api/repositories'),

  getRepositoryDetails: (id: string) =>
    request<{
      repository: Repository;
      versions: RepositoryVersion[];
      files: IndexedFile[];
      symbols: CodeSymbol[];
    }>(`/api/repositories/${id}`),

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

  semanticSearch: (id: string, query: string, layer?: AuthLayer) =>
    request<{
      hits: SemanticSearchHit[];
      mode: 'live_sie' | 'local_fallback';
      sieError: string | null;
    }>(`/api/repositories/${id}/search`, {
      method: 'POST',
      body: JSON.stringify({ query, layer, limit: 8 }),
    }),

  getGraph: (id: string) =>
    request<{
      entities: AuthorizationEntity[];
      relationships: AuthorizationRelationship[];
    }>(`/api/repositories/${id}/graph`),

  buildGraph: (id: string) =>
    request<{
      entities: AuthorizationEntity[];
      relationships: AuthorizationRelationship[];
    }>(`/api/repositories/${id}/graph/build`, { method: 'POST' }),

  listInvestigations: (repositoryId?: string) =>
    request<Investigation[]>(
      repositoryId ? `/api/investigations?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/investigations'
    ),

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
    request<{
      investigation: Investigation;
      steps: InvestigationStep[];
      tools: ToolExecution[];
    }>(`/api/investigations/${id}`),

  listFindings: (params?: { repositoryId?: string; severity?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.repositoryId) q.set('repositoryId', params.repositoryId);
    if (params?.severity) q.set('severity', params.severity);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return request<Finding[]>(qs ? `/api/findings?${qs}` : '/api/findings');
  },

  generateRepairForFinding: (findingId: string) =>
    request<RepairPlan>(`/api/findings/${findingId}/repair`, { method: 'POST' }),

  listRepairs: (repositoryId?: string) =>
    request<RepairPlan[]>(
      repositoryId ? `/api/repairs?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/repairs'
    ),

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

  listVerifications: (repositoryId?: string) =>
    request<VerificationRun[]>(
      repositoryId ? `/api/verifications?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/verifications'
    ),

  rerunVerification: (repairPlanId: string) =>
    request<VerificationRun>(`/api/verifications/${repairPlanId}/run`, { method: 'POST' }),

  listAuditLogs: (repositoryId?: string) =>
    request<AuditLog[]>(
      repositoryId ? `/api/audit-logs?repositoryId=${encodeURIComponent(repositoryId)}` : '/api/audit-logs'
    ),

  probeSafetyAction: (action: string, repositoryId?: string) =>
    request<{ allowed: boolean }>('/api/safety/probe', {
      method: 'POST',
      body: JSON.stringify({ action, repositoryId }),
    }),

  listBenchmarks: () => request<BenchmarkMetrics[]>('/api/benchmarks'),

  runBenchmarkSuite: () =>
    request<BenchmarkMetrics>('/api/benchmarks/run', { method: 'POST' }),
};
