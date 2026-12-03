import React, { useEffect, useState } from 'react';
import { FolderGit2, RefreshCw, Search, Upload, Play } from 'lucide-react';
import { api } from '../lib/api';
import type {
  AuthLayer,
  CodeSymbol,
  IndexedFile,
  Repository,
  RepositoryVersion,
  SemanticSearchHit,
} from '../../shared/types';

interface RepositoriesViewProps {
  repositories: Repository[];
  selectedRepoId: string;
  onSelectRepo: (id: string) => void;
  onRefreshRepos: () => Promise<void>;
  onStartInvestigation: (repoId: string) => void;
}

export const RepositoriesView: React.FC<RepositoriesViewProps> = ({
  repositories,
  selectedRepoId,
  onSelectRepo,
  onRefreshRepos,
  onStartInvestigation,
}) => {
  const [gitUrl, setGitUrl] = useState('');
  const [gitName, setGitName] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [details, setDetails] = useState<{
    repository: Repository;
    versions: RepositoryVersion[];
    files: IndexedFile[];
    symbols: CodeSymbol[];
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('requireRole admin policy owner');
  const [searchLayer, setSearchLayer] = useState<string>('all');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    hits: SemanticSearchHit[];
    mode: string;
    sieError: string | null;
  } | null>(null);

  const loadDetails = async (id: string) => {
    if (!id) return;
    try {
      const d = await api.getRepositoryDetails(id);
      setDetails(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (selectedRepoId) {
      loadDetails(selectedRepoId);
      setSearchResult(null);
    }
  }, [selectedRepoId]);

  const handleConnectGit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gitUrl.trim()) return;
    setConnecting(true);
    setError(null);
    try {
      const repo = await api.connectGitRepo(gitUrl.trim(), gitName.trim() || undefined);
      setGitUrl('');
      setGitName('');
      await onRefreshRepos();
      onSelectRepo(repo.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setConnecting(true);
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Zip = btoa(binary);
      const repo = await api.uploadZipRepo(file.name, base64Zip);
      await onRefreshRepos();
      onSelectRepo(repo.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
      e.target.value = '';
    }
  };

  const handleReindex = async () => {
    if (!selectedRepoId) return;
    setIndexing(true);
    setError(null);
    try {
      await api.indexRepository(selectedRepoId);
      await onRefreshRepos();
      await loadDetails(selectedRepoId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIndexing(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepoId || !searchQuery.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await api.semanticSearch(
        selectedRepoId,
        searchQuery.trim(),
        searchLayer === 'all' ? undefined : (searchLayer as AuthLayer)
      );
      setSearchResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-6">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
            Repositories &amp; Semantic Index
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
            Connect public HTTPS Git repositories or local ZIP archives, extract Python AST / JS / SQL symbols, and query Superlinked SIE vectors.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white dark:bg-[#0B111B] hover:border-teal-500/60 text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
          <Upload className="w-3.5 h-3.5 text-teal-500" />
          Upload Repository ZIP
          <input type="file" accept=".zip" onChange={handleZipUpload} className="hidden" />
        </label>
      </div>

      {error && (
        <div className="p-3.5 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Connect Git Repo Strip */}
      <form
        onSubmit={handleConnectGit}
        className="p-4 rounded-xl border border-[#D8E2EC] dark:border-[#1E2B3E] bg-white/80 dark:bg-[#0B111B]/80 backdrop-blur-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center"
      >
        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0">
          <FolderGit2 className="w-4 h-4 text-teal-500" />
          Connect Public Git Repo
        </div>
        <input
          type="url"
          value={gitUrl}
          onChange={(e) => setGitUrl(e.target.value)}
          placeholder="https://github.com/org/repository.git"
          className="flex-1 px-3.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#060A10] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
        />
        <input
          type="text"
          value={gitName}
          onChange={(e) => setGitName(e.target.value)}
          placeholder="Display name (optional)"
          className="w-full md:w-48 px-3.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#060A10] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
        />
        <button
          type="submit"
          disabled={connecting || !gitUrl.trim()}
          className="px-5 py-2 text-xs font-semibold rounded-md bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          {connecting ? 'Cloning & Indexing...' : 'Clone & Index'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Repository Registry Rail */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#D8E2EC] dark:border-[#1A2638] pb-6 lg:pb-0 lg:pr-6">
          <div className="pb-3 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-[#D8E2EC] dark:border-[#1A2638]">
            Registered Workspaces ({repositories.length})
          </div>
          <div className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
            {repositories.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectRepo(r.id)}
                className={`w-full text-left py-4 px-3 -mx-1 rounded-md transition-colors cursor-pointer ${
                  r.id === selectedRepoId
                    ? 'bg-teal-500/10 dark:bg-teal-500/12'
                    : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.025]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {r.name}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                    {r.indexingStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                  {r.description}
                </p>
                <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 flex flex-wrap gap-2">
                  <span>{r.isSyntheticFixture ? 'Synthetic Fixture' : r.sourceType}</span>
                  <span>·</span>
                  <span>{r.totalFiles} files</span>
                  <span>·</span>
                  <span>{r.relevantLines} LOC</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Repository Detail, SIE Retrieval & Source Index */}
        <div className="lg:col-span-8 space-y-8">
          {details ? (
            <>
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-5">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
                      {details.repository.name}
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap gap-2 font-mono tabular-nums">
                      <span>Branch: {details.repository.defaultBranch}</span>
                      <span>·</span>
                      <span>Snapshot: {details.versions[0]?.commitHash || 'n/a'}</span>
                      <span>·</span>
                      <span>Languages: {details.repository.languages.join(', ') || 'None'}</span>
                      <span>·</span>
                      <span>Stack: {details.repository.frameworks.join(', ') || 'None'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleReindex}
                      disabled={indexing}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D8E2EC] dark:border-[#1E2B3E] hover:border-teal-500/60 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${indexing ? 'animate-spin' : ''}`} />
                      Re-index &amp; SIE Sync
                    </button>
                    <button
                      onClick={() => onStartInvestigation(details.repository.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Audit Repository
                    </button>
                  </div>
                </div>

                {/* Superlinked SIE Semantic Retrieval */}
                <form onSubmit={handleSearch} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Superlinked SIE Semantic Code Retrieval ({details.repository.sieIndexedCount} symbols indexed)
                    </span>
                    {searchResult && (
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Engine: {searchResult.mode === 'live_sie' ? 'Live Superlinked SIE' : 'Local Fallback Adapter'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Semantic query, e.g. isAdmin role permission middleware..."
                      className="flex-1 px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                    />
                    <select
                      value={searchLayer}
                      onChange={(e) => setSearchLayer(e.target.value)}
                      className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
                    >
                      <option value="all">All Layers</option>
                      <option value="frontend">Frontend</option>
                      <option value="backend">Backend</option>
                      <option value="auth_service">Auth Service</option>
                      <option value="database">Database</option>
                      <option value="test">Tests</option>
                    </select>
                    <button
                      type="submit"
                      disabled={searching}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white whitespace-nowrap cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      {searching ? 'Querying...' : 'Semantic Search'}
                    </button>
                  </div>

                  {searchResult && (
                    <div className="border border-[#D8E2EC] dark:border-[#1E2B3E] rounded-lg divide-y divide-[#D8E2EC] dark:divide-[#1E2B3E] mt-2 bg-white dark:bg-[#070B12]">
                      {searchResult.sieError && (
                        <div className="px-3.5 py-2 text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/5">
                          SIE Notice: {searchResult.sieError}
                        </div>
                      )}
                      {searchResult.hits.map((hit) => (
                        <div key={hit.symbolId} className="p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-teal-700 dark:text-teal-400">
                              {hit.symbolName} — {hit.filePath}:{hit.startLine}-{hit.endLine}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500">
                              {hit.layer} · vec {hit.vectorScore.toFixed(3)}
                              {hit.rerankScore !== null ? ` · rerank ${hit.rerankScore.toFixed(3)}` : ''}
                            </span>
                          </div>
                          <pre className="text-[11px] font-mono bg-slate-900 dark:bg-[#04070B] p-3 rounded-md overflow-x-auto text-slate-200">
                            {hit.snippet}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>

              {/* Indexed Files */}
              <div className="space-y-3 border-t border-[#D8E2EC] dark:border-[#1A2638] pt-6">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Indexed Architecture Files ({details.files.length}) &amp; Symbols ({details.symbols.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D8E2EC] dark:border-[#1A2638] text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-4 font-medium">File Path</th>
                        <th className="py-2.5 px-3 font-medium">Layer</th>
                        <th className="py-2.5 px-3 font-medium">Language</th>
                        <th className="py-2.5 pl-4 font-medium text-right">Lines</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
                      {details.files.map((f) => (
                        <tr key={f.id} className="hover:bg-slate-100/50 dark:hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-4 font-mono text-slate-800 dark:text-slate-200">
                            {f.filePath}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{f.layer}</td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{f.language}</td>
                          <td className="py-2.5 pl-4 text-right font-mono tabular-nums text-slate-500">
                            {f.lineCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-sm text-slate-500">Select a repository to inspect details.</div>
          )}
        </div>
      </div>
    </div>
  );
};
