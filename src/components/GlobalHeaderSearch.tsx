import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  FolderGit2,
  ShieldAlert,
  SearchCode,
  ArrowRight,
} from 'lucide-react';
import type { Finding, Investigation, Repository } from '../../shared/types';

export type GlobalSearchSelection =
  | { type: 'repository'; item: Repository }
  | { type: 'finding'; item: Finding }
  | { type: 'investigation'; item: Investigation };

interface GlobalHeaderSearchProps {
  repositories: Repository[];
  findings: Finding[];
  investigations: Investigation[];
  onSelect: (selection: GlobalSearchSelection) => void;
  focusSignal?: number;
}

interface SearchResultEntry {
  key: string;
  group: 'Repositories' | 'Findings' | 'Investigations';
  title: string;
  id: string;
  meta: string;
  selection: GlobalSearchSelection;
}

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

export const GlobalHeaderSearch: React.FC<GlobalHeaderSearchProps> = ({
  repositories,
  findings,
  investigations,
  onSelect,
  focusSignal,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusSignal && focusSignal > 0) {
      inputRef.current?.focus();
      setOpen(true);
    }
  }, [focusSignal]);

  const repoNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of repositories) {
      map.set(r.id, r.name);
    }
    return map;
  }, [repositories]);

  const results = useMemo<SearchResultEntry[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const repoMatches: SearchResultEntry[] = repositories
      .filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .map((r) => ({
        key: `repo:${r.id}`,
        group: 'Repositories',
        title: r.name,
        id: r.id,
        meta: `${r.totalFiles} files · ${r.relevantLines.toLocaleString()} LOC`,
        selection: { type: 'repository', item: r },
      }));

    const findingMatches: SearchResultEntry[] = findings
      .filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q) ||
          f.ruleId.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .map((f) => ({
        key: `finding:${f.id}`,
        group: 'Findings',
        title: f.title,
        id: f.id,
        meta: `${f.severity} · ${f.status} · ${repoNameById.get(f.repositoryId) || f.repositoryId}`,
        selection: { type: 'finding', item: f },
      }));

    const investigationMatches: SearchResultEntry[] = investigations
      .filter(
        (inv) =>
          inv.title.toLowerCase().includes(q) ||
          inv.id.toLowerCase().includes(q) ||
          inv.objective.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .map((inv) => ({
        key: `inv:${inv.id}`,
        group: 'Investigations',
        title: inv.title,
        id: inv.id,
        meta: `${inv.status} · ${repoNameById.get(inv.repositoryId) || inv.repositoryId}`,
        selection: { type: 'investigation', item: inv },
      }));

    return [...repoMatches, ...findingMatches, ...investigationMatches];
  }, [query, repositories, findings, investigations, repoNameById]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, results.length]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (!isEditable && e.key === '/') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const choose = (entry: SearchResultEntry) => {
    onSelect(entry.selection);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open && query.trim()) {
      setOpen(true);
    }
    if (results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex] || results[0];
      if (target) choose(target);
    }
  };

  const showDropdown = open && query.trim().length > 0;

  const grouped = useMemo(() => {
    const groups: Array<{
      label: SearchResultEntry['group'];
      items: Array<SearchResultEntry & { flatIndex: number }>;
    }> = [];
    const byGroup = new Map<
      SearchResultEntry['group'],
      Array<SearchResultEntry & { flatIndex: number }>
    >();

    results.forEach((r, idx) => {
      const list = byGroup.get(r.group) || [];
      list.push({ ...r, flatIndex: idx });
      byGroup.set(r.group, list);
    });

    for (const label of ['Repositories', 'Findings', 'Investigations'] as const) {
      const items = byGroup.get(label);
      if (items && items.length > 0) {
        groups.push({ label, items });
      }
    }
    return groups;
  }, [results]);

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md min-w-[88px] sm:min-w-[160px]">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-[#6A8396] dark:text-[#7E99AD] absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-label="Global search for repositories, findings, or investigations"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search repos, findings, audits..."
          className="w-full h-9 pl-8 pr-16 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] dark:placeholder:text-[#6B879B] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 transition-colors"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2 p-1 text-[#6A8396] hover:text-[#0B1722] dark:hover:text-[#EFF6F8] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd
            aria-hidden="true"
            className="hidden md:inline-flex items-center absolute right-2.5 px-1.5 py-0.5 rounded border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#132333] font-mono text-[10px] text-[#5C7688] dark:text-[#89A4B8] pointer-events-none"
          >
            {IS_MAC ? '⌘K' : 'Ctrl K'}
          </kbd>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] shadow-lg overflow-hidden z-50 max-h-[420px] overflow-y-auto"
        >
          {grouped.length === 0 ? (
            <div className="px-4 py-6 text-center space-y-1.5">
              <div className="text-xs text-[#486274] dark:text-[#89A4B8]">
                No repositories, findings, or investigations match &ldquo;{query.trim()}&rdquo;.
              </div>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {grouped.map((group) => (
                <div key={group.label} className="py-1.5">
                  <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[#6A8396] dark:text-[#6B879B]">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const isActive = item.flatIndex === activeIndex;
                    const Icon =
                      item.group === 'Repositories'
                        ? FolderGit2
                        : item.group === 'Findings'
                        ? ShieldAlert
                        : SearchCode;
                    const iconColor =
                      item.group === 'Findings'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-teal-700 dark:text-teal-400';

                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(item.flatIndex)}
                        onClick={() => choose(item)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-teal-500/10 dark:bg-teal-400/12'
                            : 'hover:bg-[#EBF2F5] dark:hover:bg-[#132333]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${iconColor}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#0B1722] dark:text-[#EFF6F8] truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-[#5C7688] dark:text-[#89A4B8] truncate mt-0.5">
                              <span className="font-mono">{item.id}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{item.meta}</span>
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#6A8396] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
