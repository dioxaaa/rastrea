import React, { useEffect, useState } from 'react';
import {
  FolderGit2,
  RefreshCw,
  Search,
  Upload,
  Play,
  FlaskConical,
  FileCode2,
  LayoutTemplate,
  Server,
  KeyRound,
  Database,
  GitBranch,
} from 'lucide-react';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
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

const LAYER_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  frontend: LayoutTemplate,
  backend: Server,
  middleware: KeyRound,
  auth_service: KeyRound,
  database: Database,
  test: FlaskConical,
  config: FileCode2,
};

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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
            <FolderGit2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                Repositories
              </h1>
              <HelpTip
                title="Repositories"
                description="Choose a demo project or add your own code via Git URL or ZIP upload. Once added, click Audit to scan it for authorization gaps."
              />
            </div>
            <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
              Connect a repo or upload a ZIP to scan.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer whitespace-nowrap shrink-0 transition-colors">
          <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
          Upload ZIP Archive
          <input type="file" accept=".zip" onChange={handleZipUpload} className="hidden" />
        </label>
      </div>

      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Connect Git Form */}
      <form
        onSubmit={handleConnectGit}
        className="p-3.5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex flex-col md:flex-row gap-2.5 items-stretch md:items-center"
      >
        <div className="flex items-center gap-2 text-xs font-medium text-[#0B1722] dark:text-[#DCE9F0] px-1 shrink-0">
          <GitBranch className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <span>Clone Git Repository</span>
        </div>
        <input
          type="url"
          value={gitUrl}
          onChange={(e) => setGitUrl(e.target.value)}
          placeholder="https://github.com/org/repository.git"
          className="flex-1 px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
        />
        <input
          type="text"
          value={gitName}
          onChange={(e) => setGitName(e.target.value)}
          placeholder="Name (optional)"
          className="w-full md:w-44 px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
        />
        <button
          type="submit"
          disabled={connecting || !gitUrl.trim()}
          className="px-4 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {connecting ? 'Cloning...' : 'Clone & Index'}
        </button>
      </form>

      {/* Master-Detail Workspace Container */}
      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        {/* Left List */}
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-3 border-b border-[#D3E0E6] dark:border-[#1D3244] text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] bg-[#F7FAFB] dark:bg-[#132333]/65">
            Workspaces ({repositories.length})
          </div>
          <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
            {repositories.map((r) => {
              const isSelected = r.id === selectedRepoId;
              return (
                <button
                  key={r.id}
                  onClick={() => onSelectRepo(r.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-teal-500/10 dark:bg-teal-400/10 border-l-2 border-l-teal-700 dark:border-l-teal-400'
                      : 'hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8] truncate">
                      {r.isSyntheticFixture ? (
                        <FlaskConical className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      ) : (
                        <FolderGit2 className="w-3.5 h-3.5 text-[#5C7688] shrink-0" />
                      )}
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                      {r.indexingStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-1 line-clamp-2 pl-5.5">
                    {r.description}
                  </p>
                  <div className="mt-1.5 pl-5.5 text-[11px] font-mono tabular-nums text-[#5C7688] dark:text-[#7E99AD] flex flex-wrap gap-1.5">
                    <span>{r.isSyntheticFixture ? 'Fixture' : r.sourceType}</span>
                    <span>·</span>
                    <span>{r.totalFiles} files</span>
                    <span>·</span>
                    <span>{r.relevantLines} LOC</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-8 p-5 space-y-6">
          {details?.repository ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#D3E0E6] dark:border-[#1D3244]">
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0B1722] dark:text-white">
                    {details.repository.name}
                  </h2>
                  <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8] mt-1 flex flex-wrap gap-2 font-mono tabular-nums">
                    <span>Branch: {details.repository.defaultBranch}</span>
                    <span>·</span>
                    <span>Snapshot: {details.versions?.[0]?.commitHash || 'n/a'}</span>
                    <span>·</span>
                    <span>{(details.repository.languages || []).join(', ') || 'No languages'}</span>
                    {(details.repository.frameworks || []).length > 0 && (
                      <>
                        <span>·</span>
                        <span>{(details.repository.frameworks || []).join(', ')}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleReindex}
                    disabled={indexing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${indexing ? 'animate-spin' : ''}`} />
                    Re-index
                  </button>
                  <button
                    onClick={() => onStartInvestigation(details.repository.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run Audit
                  </button>
                </div>
              </div>

              {/* Superlinked SIE Semantic Retrieval */}
              <form onSubmit={handleSearch} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                    <Search className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    Semantic Code Search ({details.repository.sieIndexedCount} symbols indexed)
                  </span>
                  {searchResult && (
                    <span className="text-[11px] font-mono text-[#5C7688] dark:text-[#89A4B8]">
                      {searchResult.mode === 'live_sie' ? 'Superlinked SIE Live' : 'Local Vector Adapter'}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Query authorization symbols, middleware, or SQL policies..."
                    className="flex-1 px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                  />
                  <select
                    value={searchLayer}
                    onChange={(e) => setSearchLayer(e.target.value)}
                    className="px-3 py-2 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0B1722] dark:bg-[#132333] hover:bg-[#132333] dark:hover:bg-[#192E42] border border-transparent dark:border-[#1D3244] text-white whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {searching ? 'Searching...' : 'Search'}
                  </button>
                </div>

                {searchResult && (
                  <div className="border border-[#D3E0E6] dark:border-[#1D3244] rounded-md divide-y divide-[#D3E0E6] dark:divide-[#1D3244] bg-[#F7FAFB] dark:bg-[#08111A]">
                    {searchResult.sieError && (
                      <div className="px-3.5 py-2 text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/5">
                        {searchResult.sieError}
                      </div>
                    )}
                    {searchResult.hits.map((hit) => (
                      <div key={hit.symbolId} className="p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-medium text-teal-700 dark:text-teal-400">
                            {hit.symbolName} — {hit.filePath}:{hit.startLine}-{hit.endLine}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                            {hit.layer} · score {hit.vectorScore.toFixed(3)}
                            {hit.rerankScore !== null ? ` · rerank ${hit.rerankScore.toFixed(3)}` : ''}
                          </span>
                        </div>
                        <pre className="text-xs leading-5 font-mono bg-[#060E16] border border-[#1D3244] p-3 rounded-md overflow-x-auto text-[#DCE9F0]">
                          {hit.snippet}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Indexed Files Table */}
              <div className="space-y-3 pt-2 border-t border-[#D3E0E6] dark:border-[#1D3244]">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  <FileCode2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  Indexed Files ({(details.files || []).length}) &amp; Symbols ({(details.symbols || []).length})
                </div>
                <div className="overflow-x-auto border border-[#D3E0E6] dark:border-[#1D3244] rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D3E0E6] dark:border-[#1D3244] text-[#5C7688] dark:text-[#89A4B8] bg-[#F7FAFB] dark:bg-[#132333]/65">
                        <th className="py-2.5 px-3.5 font-medium">File Path</th>
                        <th className="py-2.5 px-3 font-medium">Layer</th>
                        <th className="py-2.5 px-3 font-medium">Language</th>
                        <th className="py-2.5 px-3.5 font-medium text-right">Lines</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                      {(details.files || []).map((f) => {
                        const LayerIcon = LAYER_ICON[f.layer] || FileCode2;
                        return (
                          <tr key={f.id} className="hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/40 transition-colors">
                            <td className="py-2.5 px-3.5 font-mono text-[#0B1722] dark:text-[#EFF6F8]">
                              <span className="inline-flex items-center gap-2">
                                <LayerIcon className="w-3.5 h-3.5 text-[#6A8396] shrink-0" />
                                {f.filePath}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[#486274] dark:text-[#89A4B8]">{f.layer}</td>
                            <td className="py-2.5 px-3 text-[#486274] dark:text-[#89A4B8]">{f.language}</td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8]">
                              {f.lineCount}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <FolderGit2 className="w-4 h-4 text-[#5C7688]" />
              </div>
              <div className="text-xs text-[#5C7688] dark:text-[#89A4B8]">
                Select a repository from the list to inspect files and run semantic search.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
