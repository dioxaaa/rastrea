import { SIEClient } from '@superlinked/sie-sdk';
import { getDb, newId } from '../db.ts';
import { AuditService } from './safetyService.ts';
import type { AuthLayer, SIEHealthStatus, SemanticSearchHit } from '../../shared/types.ts';

const DEFAULT_ENCODE_MODEL = 'BAAI/bge-m3';
const DEFAULT_SCORE_MODEL = 'BAAI/bge-reranker-v2-m3';

function getSieConfig() {
  const apiKey = process.env.SIE_API_KEY?.trim() || '';
  const baseUrl = process.env.SIE_BASE_URL?.trim() || 'https://api.superlinked.com';
  return { apiKey, baseUrl };
}

export function validateSieApiKey(apiKey: string): {
  configured: boolean;
  valid: boolean;
  error: string | null;
} {
  const trimmed = apiKey.trim();
  if (!trimmed || trimmed === 'MY_SIE_API_KEY') {
    return {
      configured: false,
      valid: false,
      error: 'SIE_API_KEY environment variable is not configured; using labeled local adapter.',
    };
  }

  if (/[\u2026]/.test(trimmed) || trimmed.includes('...')) {
    return {
      configured: true,
      valid: false,
      error:
        'SIE_API_KEY contains a masked/truncated ellipsis ("…" or "..."). Replace SIE_API_KEY in Settings -> Secrets with your full unmasked sk-sie-... key from Superlinked.',
    };
  }

  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) {
      return {
        configured: true,
        valid: false,
        error: `SIE_API_KEY contains a non-ASCII or whitespace character (charCode ${code} at index ${i}). Paste the full plain-ASCII sk-sie-... key into Settings -> Secrets.`,
      };
    }
  }

  return { configured: true, valid: true, error: null };
}

function createSieClient(): SIEClient | null {
  const { apiKey, baseUrl } = getSieConfig();
  const validation = validateSieApiKey(apiKey);
  if (!validation.valid) return null;
  return new SIEClient(baseUrl, {
    apiKey: apiKey.trim(),
    waitForCapacity: false,
    timeoutMs: 12000,
    provisionTimeout: 15000,
  });
}

function getVectorStats(): NonNullable<SIEHealthStatus['vectorStats']> {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT
        SUM(CASE WHEN retrieval_source = 'sie_semantic' THEN 1 ELSE 0 END) AS live_cnt,
        SUM(CASE WHEN retrieval_source != 'sie_semantic' THEN 1 ELSE 0 END) AS fallback_cnt
       FROM sie_embeddings`
    )
    .get() as { live_cnt: number | null; fallback_cnt: number | null };

  const repoCounts = db
    .prepare(
      `SELECT
        COUNT(*) AS total_repos,
        SUM(CASE WHEN EXISTS (
          SELECT 1 FROM sie_embeddings e
          WHERE e.repository_id = repositories.id AND e.retrieval_source = 'sie_semantic'
        ) THEN 1 ELSE 0 END) AS synced_repos
       FROM repositories`
    )
    .get() as { total_repos: number; synced_repos: number | null };

  return {
    liveSieVectors: counts.live_cnt || 0,
    fallbackVectors: counts.fallback_cnt || 0,
    repositoriesSynced: repoCounts.synced_repos || 0,
    totalRepositories: repoCounts.total_repos || 0,
  };
}

/**
 * Deterministic local semantic projection used ONLY when live SIE_API_KEY is absent
 * or SIE Serverless is unreachable. Always labeled `local_fallback` and never
 * misrepresented as live Superlinked SIE output.
 */
function buildLocalFallbackVector(text: string, dims = 128): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  // Domain semantic synonym buckets so related auth concepts cluster
  const synonymGroups: string[][] = [
    ['admin', 'administrator', 'superuser', 'super_admin', 'isadmin', 'privileged'],
    ['role', 'roles', 'rbac', 'requirerole', 'checkrole', 'permission', 'permissions', 'capability'],
    ['auth', 'authorize', 'authorization', 'authenticate', 'requireauth', 'middleware', 'guard'],
    ['delete', 'remove', 'suspend', 'destroy', 'drop', 'revoke'],
    ['policy', 'rls', 'row', 'level', 'security', 'using', 'postgres', 'sql', 'select', 'table'],
    ['owner', 'owner_id', 'tenant', 'org_id', 'invoices', 'ownership', 'belongs'],
    ['profile', 'patch', 'update', 'req.body', 'spread', 'escalate', 'mass', 'assignment'],
    ['test', 'assert', '403', '401', 'forbidden', 'unauthorized', 'denied'],
  ];

  const expanded = [...tokens];
  for (const tok of tokens) {
    for (let gIdx = 0; gIdx < synonymGroups.length; gIdx++) {
      if (synonymGroups[gIdx].some((w) => tok.includes(w) || w.includes(tok))) {
        expanded.push(`__sem_group_${gIdx}`);
      }
    }
  }

  for (const token of expanded) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const bucket = Math.abs(hash) % dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * (token.startsWith('__sem_group_') ? 1.8 : 1.0);
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => v / norm);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

let cachedHealth: SIEHealthStatus | null = null;
let lastCheckedApiKey = '';

export const SIERetrievalService = {
  async checkHealth(forceRefresh = false): Promise<SIEHealthStatus> {
    const { apiKey, baseUrl } = getSieConfig();
    if (
      cachedHealth &&
      !forceRefresh &&
      lastCheckedApiKey === apiKey &&
      Date.now() - Date.parse(cachedHealth.checkedAt) < 30_000
    ) {
      return {
        ...cachedHealth,
        vectorStats: getVectorStats(),
      };
    }

    lastCheckedApiKey = apiKey;
    const checkedAt = new Date().toISOString();
    const keyCheck = validateSieApiKey(apiKey);

    if (!keyCheck.valid) {
      cachedHealth = {
        configured: keyCheck.configured,
        reachable: false,
        baseUrl,
        mode: 'local_fallback',
        encodeModel: DEFAULT_ENCODE_MODEL,
        scoreModel: DEFAULT_SCORE_MODEL,
        lastError: keyCheck.error,
        checkedAt,
        vectorStats: getVectorStats(),
      };
      return cachedHealth;
    }

    try {
      const client = createSieClient()!;
      const probe = await client.encode(DEFAULT_ENCODE_MODEL, {
        text: 'authorization middleware permission check',
      });
      const ok = Boolean(probe.dense && probe.dense.length > 0);
      cachedHealth = {
        configured: true,
        reachable: ok,
        baseUrl,
        mode: ok ? 'live_sie' : 'local_fallback',
        encodeModel: probe.model || DEFAULT_ENCODE_MODEL,
        scoreModel: DEFAULT_SCORE_MODEL,
        lastError: ok ? null : 'SIE encode returned empty embedding vector.',
        checkedAt,
        vectorStats: getVectorStats(),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      cachedHealth = {
        configured: true,
        reachable: false,
        baseUrl,
        mode: 'local_fallback',
        encodeModel: DEFAULT_ENCODE_MODEL,
        scoreModel: DEFAULT_SCORE_MODEL,
        lastError: msg,
        checkedAt,
        vectorStats: getVectorStats(),
      };
    }

    return cachedHealth;
  },

  async syncAllRepositoriesToLiveSie(forceAll = false): Promise<{
    repositoriesSynced: number;
    vectorsIndexed: number;
    mode: 'live_sie' | 'local_fallback';
    error: string | null;
  }> {
    const health = await this.checkHealth(true);
    if (health.mode !== 'live_sie') {
      return {
        repositoriesSynced: 0,
        vectorsIndexed: 0,
        mode: 'local_fallback',
        error: health.lastError,
      };
    }

    const db = getDb();
    const repos = db
      .prepare(`SELECT id FROM repositories WHERE indexing_status = 'indexed'`)
      .all() as Array<{ id: string }>;

    let repositoriesSynced = 0;
    let vectorsIndexed = 0;
    let lastErr: string | null = null;

    for (const r of repos) {
      if (!forceAll) {
        const hasFallbackOrEmpty = db
          .prepare(
            `SELECT
              COUNT(*) AS total,
              SUM(CASE WHEN retrieval_source != 'sie_semantic' THEN 1 ELSE 0 END) AS fallback_cnt
             FROM sie_embeddings WHERE repository_id = ?`
          )
          .get(r.id) as { total: number; fallback_cnt: number | null };
        if (hasFallbackOrEmpty.total > 0 && (hasFallbackOrEmpty.fallback_cnt || 0) === 0) {
          continue;
        }
      }
      const res = await this.indexRepositorySymbols(r.id);
      if (res.mode === 'live_sie') {
        repositoriesSynced += 1;
        vectorsIndexed += res.indexedCount;
      } else if (res.error) {
        lastErr = res.error;
      }
    }

    return {
      repositoriesSynced,
      vectorsIndexed,
      mode: lastErr && repositoriesSynced === 0 ? 'local_fallback' : 'live_sie',
      error: lastErr,
    };
  },

  async indexRepositorySymbols(repositoryId: string): Promise<{
    indexedCount: number;
    mode: 'live_sie' | 'local_fallback';
    error: string | null;
  }> {
    const db = getDb();
    const symbols = db
      .prepare(
        `SELECT * FROM code_symbols WHERE repository_id = ?
         ORDER BY auth_relevant DESC, start_line ASC LIMIT 400`
      )
      .all(repositoryId) as Array<Record<string, unknown>>;

    if (symbols.length === 0) {
      return { indexedCount: 0, mode: 'local_fallback', error: null };
    }

    const docs = symbols.map((s) => ({
      symbolId: String(s.id),
      filePath: String(s.file_path),
      symbolName: String(s.symbol_name),
      layer: String(s.layer),
      language: String(s.language),
      text: `[${s.layer}] ${s.file_path}:${s.start_line}-${s.end_line} ${s.symbol_name} (${s.symbol_kind})\n${s.signature}\n${s.excerpt}`,
    }));

    const { apiKey } = getSieConfig();
    const keyValidation = validateSieApiKey(apiKey);
    const client = createSieClient();
    let vectors: number[][] = [];
    let mode: 'live_sie' | 'local_fallback' = 'local_fallback';
    let modelName = 'local-token-projection-v1';
    let retrievalSource: 'sie_semantic' | 'local_fallback' = 'local_fallback';
    let sieError: string | null = keyValidation.valid ? null : keyValidation.error;

    if (client) {
      try {
        const batchResults = [];
        // Encode in chunks of 25 items per SIE request
        for (let i = 0; i < docs.length; i += 25) {
          const chunk = docs.slice(i, i + 25);
          const encoded = await client.encode(
            DEFAULT_ENCODE_MODEL,
            chunk.map((d) => ({ id: d.symbolId, text: d.text }))
          );
          batchResults.push(...encoded);
        }
        vectors = batchResults.map((res) => Array.from(res.dense || []));
        if (vectors.length === docs.length && vectors[0]?.length > 0) {
          mode = 'live_sie';
          modelName = DEFAULT_ENCODE_MODEL;
          retrievalSource = 'sie_semantic';
        }
      } catch (err) {
        sieError = err instanceof Error ? err.message : String(err);
        vectors = [];
      }
    }

    if (vectors.length !== docs.length) {
      vectors = docs.map((d) => buildLocalFallbackVector(d.text));
      mode = 'local_fallback';
      modelName = 'local-fallback-adapter';
      retrievalSource = 'local_fallback';
    }

    const now = new Date().toISOString();
    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM sie_embeddings WHERE repository_id = ?').run(repositoryId);
      const stmt = db.prepare(
        `INSERT INTO sie_embeddings (
          id, repository_id, symbol_id, file_path, symbol_name, layer, language,
          document_text, model_name, retrieval_source, vector_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (let i = 0; i < docs.length; i++) {
        const doc = docs[i];
        stmt.run(
          newId('emb'),
          repositoryId,
          doc.symbolId,
          doc.filePath,
          doc.symbolName,
          doc.layer,
          doc.language,
          doc.text,
          modelName,
          retrievalSource,
          JSON.stringify(vectors[i]),
          now
        );
      }

      db.prepare('UPDATE repositories SET sie_indexed_count = ? WHERE id = ?').run(
        docs.length,
        repositoryId
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    AuditService.log({
      repositoryId,
      actor: 'SIERetrievalService',
      actionType: 'sie_index_symbols',
      resourceType: 'repository',
      resourceId: repositoryId,
      decision: 'allowed',
      details: `Indexed ${docs.length} structured code symbols via ${mode} (${modelName})${sieError ? `; fallback reason: ${sieError}` : ''}`,
    });

    return { indexedCount: docs.length, mode, error: sieError };
  },

  async semanticSearch(
    repositoryId: string,
    query: string,
    filters: { layer?: AuthLayer; language?: string; limit?: number } = {}
  ): Promise<{
    hits: SemanticSearchHit[];
    mode: 'live_sie' | 'local_fallback';
    sieError: string | null;
  }> {
    const db = getDb();
    const limit = Math.min(filters.limit ?? 8, 25);

    const loadRows = () => {
      let sql = `
        SELECT e.*, s.start_line, s.end_line, s.excerpt
        FROM sie_embeddings e
        JOIN code_symbols s ON s.id = e.symbol_id
        WHERE e.repository_id = ?
      `;
      const params: Array<string> = [repositoryId];
      if (filters.layer) {
        sql += ' AND e.layer = ?';
        params.push(filters.layer);
      }
      if (filters.language) {
        sql += ' AND e.language = ?';
        params.push(filters.language);
      }
      return db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    };

    let rows = loadRows();
    if (rows.length === 0) {
      return { hits: [], mode: 'local_fallback', sieError: null };
    }

    const { apiKey } = getSieConfig();
    const keyValidation = validateSieApiKey(apiKey);
    const client = createSieClient();
    let storedSource = String(rows[0].retrieval_source);

    // If embeddings were previously built under local_fallback, automatically upgrade to live SIE when valid key is present
    if (storedSource !== 'sie_semantic' && client) {
      const upgraded = await this.indexRepositorySymbols(repositoryId);
      if (upgraded.mode === 'live_sie') {
        rows = loadRows();
        storedSource = rows[0] ? String(rows[0].retrieval_source) : storedSource;
      }
    }

    let queryVector: number[] | null = null;
    let mode: 'live_sie' | 'local_fallback' = 'local_fallback';
    let sieError: string | null = keyValidation.valid ? null : keyValidation.error;

    if (client && storedSource === 'sie_semantic') {
      try {
        const encoded = await client.encode(DEFAULT_ENCODE_MODEL, { text: query }, { isQuery: true });
        if (encoded.dense && encoded.dense.length > 0) {
          queryVector = Array.from(encoded.dense);
          mode = 'live_sie';
        }
      } catch (err) {
        sieError = err instanceof Error ? err.message : String(err);
      }
    }

    if (!queryVector) {
      queryVector = buildLocalFallbackVector(query);
      mode = 'local_fallback';
    }

    // Cosine similarity ranking against matching vector dimension
    const scoredCandidates = rows
      .map((r) => {
        const vec = JSON.parse(String(r.vector_json)) as number[];
        const score =
          vec.length === queryVector!.length
            ? cosineSimilarity(queryVector!, vec)
            : cosineSimilarity(buildLocalFallbackVector(query), buildLocalFallbackVector(String(r.document_text)));
        return {
          row: r,
          vectorScore: Number(score.toFixed(4)),
        };
      })
      .sort((a, b) => b.vectorScore - a.vectorScore)
      .slice(0, Math.max(limit, 10));

    // Cross-encoder reranking with SIE client.score when live SIE is active
    const rerankScores = new Map<string, number>();
    if (mode === 'live_sie' && client && scoredCandidates.length > 0) {
      try {
        const reranked = await client.score(
          DEFAULT_SCORE_MODEL,
          { text: query },
          scoredCandidates.map((c) => ({
            id: String(c.row.symbol_id),
            text: String(c.row.document_text),
          }))
        );
        for (const entry of reranked.scores) {
          if (entry.itemId) {
            rerankScores.set(entry.itemId, Number(entry.score.toFixed(4)));
          }
        }
      } catch (err) {
        sieError = err instanceof Error ? err.message : String(err);
      }
    }

    const hits: SemanticSearchHit[] = scoredCandidates
      .map((c) => {
        const symId = String(c.row.symbol_id);
        const rerankScore = rerankScores.has(symId) ? rerankScores.get(symId)! : null;
        return {
          symbolId: symId,
          repositoryId: String(c.row.repository_id),
          filePath: String(c.row.file_path),
          symbolName: String(c.row.symbol_name),
          layer: c.row.layer as AuthLayer,
          language: String(c.row.language),
          startLine: Number(c.row.start_line),
          endLine: Number(c.row.end_line),
          snippet: String(c.row.excerpt),
          vectorScore: c.vectorScore,
          rerankScore,
          retrievalSource: (mode === 'live_sie' ? 'sie_semantic' : 'local_fallback') as
            | 'sie_semantic'
            | 'local_fallback',
        };
      })
      .sort((a, b) => (b.rerankScore ?? b.vectorScore) - (a.rerankScore ?? a.vectorScore))
      .slice(0, limit);

    return { hits, mode, sieError };
  },
};
