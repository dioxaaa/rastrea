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
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Repositories & Semantic Indexing
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Connect HTTPS Git repositories or local ZIP archives, parse AST/SQL symbols, and index vectors in Superlinked SIE.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
          <Upload className="w-3.5 h-3.5" />
          Upload Repository ZIP
          <input type="file" accept=".zip" onChange={handleZipUpload} className="hidden" />
        </label>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Connect Git Repo Form */}
      <form
        onSubmit={handleConnectGit}
        className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center"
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
          className="flex-1 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
        />
        <input
          type="text"
          value={gitName}
          onChange={(e) => setGitName(e.target.value)}
          placeholder="Display name (optional)"
          className="w-full md:w-48 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
        />
        <button
          type="submit"
          disabled={connecting || !gitUrl.trim()}
          className="px-4 py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          {connecting ? 'Cloning & Indexing...' : 'Clone & Index'}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Repository List */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg divide-y divide-[#DCE4EC] dark:divide-[#1B2638] self-start">
          <div className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Registered Repositories ({repositories.length})
          </div>
          {repositories.map((r) => (
            <button
              key={r.id}
              onClick={() => onSelectRepo(r.id)}
              className={`w-full text-left p-4 transition-colors cursor-pointer ${
                r.id === selectedRepoId
                  ? 'bg-teal-50/80 dark:bg-teal-950/35'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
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

        {/* Repository Detail & SIE Search */}
        <div className="lg:col-span-8 space-y-6">
          {details ? (
            <>
              <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${indexing ? 'animate-spin' : ''}`} />
                      Re-index & SIE Sync
                    </button>
                    <button
                      onClick={() => onStartInvestigation(details.repository.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Audit Repository
                    </button>
                  </div>
                </div>

                {/* Superlinked SIE Semantic Retrieval Testbed */}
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
                      className="flex-1 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                    />
                    <select
                      value={searchLayer}
                      onChange={(e) => setSearchLayer(e.target.value)}
                      className="px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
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
                    <div className="border border-[#DCE4EC] dark:border-[#1B2638] rounded-md divide-y divide-[#DCE4EC] dark:divide-[#1B2638] mt-2">
                      {searchResult.sieError && (
                        <div className="px-3 py-2 text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/5">
                          SIE Notice: {searchResult.sieError}
                        </div>
                      )}
                      {searchResult.hits.map((hit) => (
                        <div key={hit.symbolId} className="p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-medium text-teal-700 dark:text-teal-400">
                              {hit.symbolName} — {hit.filePath}:{hit.startLine}-{hit.endLine}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500">
                              {hit.layer} · vec {hit.vectorScore.toFixed(3)}
                              {hit.rerankScore !== null ? ` · rerank ${hit.rerankScore.toFixed(3)}` : ''}
                            </span>
                          </div>
                          <pre className="text-[11px] font-mono bg-slate-50 dark:bg-[#080D14] p-2 rounded overflow-x-auto text-slate-700 dark:text-slate-300">
                            {hit.snippet}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </form>
              </div>

              {/* Indexed Files Table */}
              <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#DCE4EC] dark:border-[#1B2638] text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Indexed Architecture Files ({details.files.length}) & Symbols ({details.symbols.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE4EC] dark:border-[#1B2638] text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-medium">File Path</th>
                        <th className="py-2.5 px-3 font-medium">Layer</th>
                        <th className="py-2.5 px-3 font-medium">Language</th>
                        <th className="py-2.5 px-4 font-medium text-right">Lines</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE4EC] dark:divide-[#1B2638]">
                      {details.files.map((f) => (
                        <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                          <td className="py-2 px-4 font-mono text-slate-800 dark:text-slate-200">
                            {f.filePath}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{f.layer}</td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{f.language}</td>
                          <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-500">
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
            <div className="p-8 text-sm text-slate-500">Select a repository to inspect details.</div>
          )}
        </div>
      </div>
    </div>
  );
};
