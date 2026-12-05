import type {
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

const STORAGE_KEY = 'rastrea_offline_snapshot_v1';

export interface OfflineSnapshot {
  savedAt: string;
  overview?: {
    stats: OverviewStats;
    sie: SIEHealthStatus;
    backendRuntime?: string;
    superlinkedConfigured?: boolean;
    sieEngine?: string;
    recentLogs: AuditLog[];
    latestBenchmark: BenchmarkMetrics | null;
  };
  repositories?: Repository[];
  repoDetails?: Record<
    string,
    {
      repository: Repository;
      versions: RepositoryVersion[];
      files: IndexedFile[];
      symbols: CodeSymbol[];
    }
  >;
  graphs?: Record<
    string,
    {
      entities: AuthorizationEntity[];
      relationships: AuthorizationRelationship[];
    }
  >;
  investigations?: Investigation[];
  investigationDetails?: Record<
    string,
    {
      investigation: Investigation;
      steps: InvestigationStep[];
      tools: ToolExecution[];
    }
  >;
  findings?: Finding[];
  repairs?: RepairPlan[];
  verifications?: VerificationRun[];
  auditLogs?: AuditLog[];
  benchmarks?: BenchmarkMetrics[];
}

function readStore(): OfflineSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { savedAt: new Date().toISOString() };
    return JSON.parse(raw) as OfflineSnapshot;
  } catch {
    return { savedAt: new Date().toISOString() };
  }
}

function writeStore(next: OfflineSnapshot): void {
  try {
    next.savedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota overflow
  }
}

export const offlineStore = {
  getSnapshot(): OfflineSnapshot {
    return readStore();
  },

  getCacheSummary(): { savedAt: string | null; cachedRepos: number; cachedFindings: number; bytes: number } {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { savedAt: null, cachedRepos: 0, cachedFindings: 0, bytes: 0 };
      const parsed = JSON.parse(raw) as OfflineSnapshot;
      return {
        savedAt: parsed.savedAt || null,
        cachedRepos: parsed.repositories?.length ?? 0,
        cachedFindings: parsed.findings?.length ?? 0,
        bytes: raw.length,
      };
    } catch {
      return { savedAt: null, cachedRepos: 0, cachedFindings: 0, bytes: 0 };
    }
  },

  clearCache(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  },

  update<K extends keyof OfflineSnapshot>(key: K, value: OfflineSnapshot[K]): void {
    const s = readStore();
    s[key] = value;
    writeStore(s);
  },

  updateNested<K extends 'repoDetails' | 'graphs' | 'investigationDetails'>(
    bucket: K,
    id: string,
    value: NonNullable<OfflineSnapshot[K]>[string]
  ): void {
    const s = readStore();
    const map = (s[bucket] || {}) as Record<string, unknown>;
    map[id] = value;
    (s[bucket] as Record<string, unknown>) = map;
    writeStore(s);
  },

  offlineSemanticSearch(repositoryId: string, query: string, layer?: AuthLayer): SemanticSearchHit[] {
    const s = readStore();
    const syms = s.repoDetails?.[repositoryId]?.symbols || [];
    const tokens = query
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((t) => t.length > 1);

    const filtered = layer ? syms.filter((sym) => sym.layer === layer) : syms;
    const scored: SemanticSearchHit[] = filtered.map((sym) => {
      const hay = `${sym.symbolName} ${sym.filePath} ${sym.signature} ${sym.excerpt}`.toLowerCase();
      let score = 0.25;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 0.14;
      }
      if (sym.authRelevant) score += 0.1;
      return {
        symbolId: sym.id,
        repositoryId: sym.repositoryId,
        filePath: sym.filePath,
        symbolName: sym.symbolName,
        layer: sym.layer,
        language: sym.language,
        startLine: sym.startLine,
        endLine: sym.endLine,
        snippet: sym.excerpt,
        vectorScore: Number(Math.min(0.99, score).toFixed(4)),
        rerankScore: null,
        retrievalSource: 'local_fallback',
      };
    });
    scored.sort((a, b) => b.vectorScore - a.vectorScore);
    return scored.slice(0, 8);
  },
};
