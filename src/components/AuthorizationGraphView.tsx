import React, { useEffect, useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, RefreshCw, Network, MousePointerClick } from 'lucide-react';
import { api } from '../lib/api';
import { HelpTip } from './HelpTip';
import type {
  AuthorizationEntity,
  AuthorizationRelationship,
  Repository,
} from '../../shared/types';

interface AuthorizationGraphViewProps {
  repositories: Repository[];
  selectedRepoId: string;
  onSelectRepo: (id: string) => void;
}

const LAYER_COLUMNS: Record<string, number> = {
  auth_service: 130,
  frontend: 340,
  middleware: 540,
  backend: 730,
  database: 940,
  test: 1130,
  config: 540,
};

const LAYER_LABELS = [
  { layer: 'auth_service', label: 'Roles & Auth' },
  { layer: 'frontend', label: 'Frontend UI' },
  { layer: 'middleware', label: 'Middleware' },
  { layer: 'backend', label: 'Backend API' },
  { layer: 'database', label: 'Database & RLS' },
  { layer: 'test', label: 'Regression Tests' },
];

export const AuthorizationGraphView: React.FC<AuthorizationGraphViewProps> = ({
  repositories,
  selectedRepoId,
  onSelectRepo,
}) => {
  const [entities, setEntities] = useState<AuthorizationEntity[]>([]);
  const [relationships, setRelationships] = useState<AuthorizationRelationship[]>([]);
  const [search, setSearch] = useState('');
  const [layerFilter, setLayerFilter] = useState('all');
  const [onlyContradictions, setOnlyContradictions] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number } | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadGraph = async (repoId: string) => {
    if (!repoId) {
      setEntities([]);
      setRelationships([]);
      return;
    }
    setError(null);
    try {
      const g = await api.getGraph(repoId);
      setEntities(Array.isArray(g?.entities) ? g.entities : []);
      setRelationships(Array.isArray(g?.relationships) ? g.relationships : []);
      setSelectedEntityId(null);
      setSelectedRelId(null);
    } catch (err) {
      setEntities([]);
      setRelationships([]);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    loadGraph(selectedRepoId);
  }, [selectedRepoId]);

  const handleRebuild = async () => {
    if (!selectedRepoId) return;
    setRebuilding(true);
    setError(null);
    try {
      const g = await api.buildGraph(selectedRepoId);
      setEntities(Array.isArray(g?.entities) ? g.entities : []);
      setRelationships(Array.isArray(g?.relationships) ? g.relationships : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRebuilding(false);
    }
  };

  const safeEntities = Array.isArray(entities) ? entities : [];
  const safeRelationships = Array.isArray(relationships) ? relationships : [];

  const filteredRelationships = useMemo(() => {
    return safeRelationships.filter((r) => !onlyContradictions || r.contradicts || !r.supported);
  }, [safeRelationships, onlyContradictions]);

  const filteredEntities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeEntities.filter((e) => {
      if (layerFilter !== 'all' && e.layer !== layerFilter) return false;
      if (q && !e.name.toLowerCase().includes(q) && !e.filePath.toLowerCase().includes(q)) {
        return false;
      }
      if (onlyContradictions) {
        return filteredRelationships.some(
          (r) => r.sourceEntityId === e.id || r.targetEntityId === e.id
        );
      }
      return true;
    });
  }, [safeEntities, layerFilter, search, onlyContradictions, filteredRelationships]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const countsByLayer = new Map<string, number>();

    for (const ent of filteredEntities) {
      const idx = countsByLayer.get(ent.layer) ?? 0;
      countsByLayer.set(ent.layer, idx + 1);
      const x = LAYER_COLUMNS[ent.layer] ?? 540;
      const y = 95 + idx * 82;
      map.set(ent.id, { x, y });
    }
    return map;
  }, [filteredEntities]);

  const selectedEntity = safeEntities.find((e) => e.id === selectedEntityId) || null;
  const selectedRel = safeRelationships.find((r) => r.id === selectedRelId) || null;

  const connectedRels = useMemo(() => {
    if (!selectedEntityId) return [];
    return safeRelationships.filter(
      (r) => r.sourceEntityId === selectedEntityId || r.targetEntityId === selectedEntityId
    );
  }, [selectedEntityId, safeRelationships]);

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3 text-xs rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
            <Network className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                Authorization Topology
              </h1>
              <HelpTip
                title="Authorization Topology"
                description="Visual map showing how roles, UI screens, API endpoints, and database rules connect. Red lines highlight permission mismatches; click any node or line for details."
              />
            </div>
            <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
              Map roles, UI checks, API routes, and DB rules.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedRepoId}
            onChange={(e) => onSelectRepo(e.target.value)}
            className="px-3 py-2 text-xs rounded-md bg-white dark:bg-[#0D1824] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          >
            {repositories.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button
            onClick={handleRebuild}
            disabled={rebuilding}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#0B1722] dark:text-[#DCE9F0] cursor-pointer whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-teal-700 dark:text-teal-400 ${rebuilding ? 'animate-spin' : ''}`} />
            Rebuild Graph
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824]">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter node or file..."
            className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] w-52 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          />
          <select
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-md bg-[#F7FAFB] dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          >
            <option value="all">All Layers</option>
            <option value="auth_service">Roles &amp; Auth</option>
            <option value="frontend">Frontend UI</option>
            <option value="middleware">Middleware</option>
            <option value="backend">Backend API</option>
            <option value="database">Database &amp; RLS</option>
            <option value="test">Tests</option>
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-[#486274] dark:text-[#B4C8D6] cursor-pointer select-none pl-1">
            <input
              type="checkbox"
              checked={onlyContradictions}
              onChange={(e) => setOnlyContradictions(e.target.checked)}
              className="rounded border-[#89A4B8] accent-teal-600"
            />
            Conflicts &amp; gaps only
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}
            className="p-1.5 rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#486274] dark:text-[#9BB3C4] cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono tabular-nums text-[#5C7688] dark:text-[#89A4B8] w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))}
            className="p-1.5 rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#486274] dark:text-[#9BB3C4] cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded-md border border-[#D3E0E6] dark:border-[#1D3244] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] text-[#486274] dark:text-[#9BB3C4] cursor-pointer"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Unified Graph + Inspector Frame */}
      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[#D3E0E6] dark:divide-[#1D3244] overflow-hidden">
        {/* SVG Canvas */}
        <div
          className="xl:col-span-8 bg-[#F2F6F8] dark:bg-[#060E16] rastrea-canvas-grid overflow-hidden relative select-none"
          style={{ height: 560 }}
          onMouseDown={(e) => setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y })}
          onMouseMove={(e) => {
            if (dragging) {
              setPan({ x: e.clientX - dragging.startX, y: e.clientY - dragging.startY });
            }
          }}
          onMouseUp={() => setDragging(null)}
          onMouseLeave={() => setDragging(null)}
        >
          <svg className="w-full h-full cursor-grab active:cursor-grabbing" viewBox="0 0 1240 560">
            <defs>
              <marker id="arrow-ok" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="var(--accent-secondary)" />
              </marker>
              <marker id="arrow-bad" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#DC2626" />
              </marker>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {LAYER_LABELS.map((col) => {
                const x = LAYER_COLUMNS[col.layer];
                return (
                  <g key={col.layer}>
                    <line
                      x1={x}
                      y1={42}
                      x2={x}
                      y2={530}
                      stroke="currentColor"
                      className="text-[#D3E0E6] dark:text-[#1D3244]"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={x}
                      y={26}
                      textAnchor="middle"
                      className="fill-[#5C7688] dark:fill-[#89A4B8] text-[11px] font-mono font-medium"
                    >
                      {col.label}
                    </text>
                  </g>
                );
              })}

              {filteredRelationships.map((rel) => {
                const src = positions.get(rel.sourceEntityId);
                const dst = positions.get(rel.targetEntityId);
                if (!src || !dst) return null;
                const isSelected = rel.id === selectedRelId;
                const isHighlighted =
                  isSelected ||
                  rel.sourceEntityId === selectedEntityId ||
                  rel.targetEntityId === selectedEntityId;
                const isConflict = rel.contradicts || !rel.supported;

                const mx = (src.x + dst.x) / 2;
                const d = `M ${src.x} ${src.y} C ${mx} ${src.y}, ${mx} ${dst.y}, ${dst.x} ${dst.y}`;

                return (
                  <g
                    key={rel.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRelId(rel.id);
                      setSelectedEntityId(null);
                    }}
                    className="cursor-pointer"
                  >
                    <path
                      d={d}
                      fill="none"
                      stroke={isConflict ? '#DC2626' : isHighlighted ? '#14B8A6' : '#5C7688'}
                      strokeWidth={isSelected ? 3 : isHighlighted ? 2.2 : 1.4}
                      strokeOpacity={selectedEntityId && !isHighlighted ? 0.2 : 0.85}
                      strokeDasharray={isConflict ? '6 4' : undefined}
                      markerEnd={isConflict ? 'url(#arrow-bad)' : 'url(#arrow-ok)'}
                    />
                  </g>
                );
              })}

              {filteredEntities.map((ent) => {
                const pos = positions.get(ent.id);
                if (!pos) return null;
                const isSelected = ent.id === selectedEntityId;
                const hasConflict = safeRelationships.some(
                  (r) =>
                    (r.sourceEntityId === ent.id || r.targetEntityId === ent.id) &&
                    (r.contradicts || !r.supported)
                );

                return (
                  <g
                    key={ent.id}
                    transform={`translate(${pos.x - 76}, ${pos.y - 24})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEntityId(ent.id);
                      setSelectedRelId(null);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      width={152}
                      height={48}
                      rx={6}
                      className={
                        isSelected
                          ? 'fill-[#0F766E] stroke-[#2DD4BF]'
                          : hasConflict
                          ? 'fill-red-50 dark:fill-red-950/60 stroke-red-500'
                          : 'fill-white dark:fill-[#0D1824] stroke-[#C0D1DA] dark:stroke-[#233B50]'
                      }
                      strokeWidth={isSelected ? 2 : 1}
                    />
                    <text
                      x={10}
                      y={18}
                      className={`text-[10px] font-mono ${
                        isSelected ? 'fill-teal-100' : 'fill-[#5C7688] dark:fill-[#89A4B8]'
                      }`}
                    >
                      {ent.entityType}
                    </text>
                    <text
                      x={10}
                      y={35}
                      className={`text-[11px] font-medium ${
                        isSelected ? 'fill-white' : 'fill-[#0B1722] dark:fill-[#EFF6F8]'
                      }`}
                    >
                      {ent.name.length > 20 ? `${ent.name.slice(0, 19)}…` : ent.name}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-md bg-white/95 dark:bg-[#0D1824]/95 border border-[#D3E0E6] dark:border-[#1D3244] text-[11px] text-[#486274] dark:text-[#9BB3C4] flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-teal-700 dark:text-teal-400">
              <span className="w-3.5 h-0.5 bg-teal-600 dark:bg-teal-400 inline-block" />
              Verified path
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-red-600 dark:text-red-400">
              <span className="w-3.5 border-t-2 border-dashed border-red-600 dark:border-red-400 inline-block" />
              Conflict or gap
            </span>
          </div>
        </div>

        {/* Right Inspector */}
        <div className="xl:col-span-4 p-5 space-y-4">
          <div className="pb-3 border-b border-[#D3E0E6] dark:border-[#1D3244] flex items-center gap-2">
            <MousePointerClick className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-sm font-semibold text-[#0B1722] dark:text-white">
              Node &amp; Edge Inspector
            </h2>
          </div>

          {selectedRel ? (
            <div className="space-y-4 text-xs">
              <div className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                {selectedRel.relationshipType}
              </div>
              <p className="text-[#486274] dark:text-[#9BB3C4] leading-relaxed">
                {selectedRel.explanation}
              </p>
              <div className="space-y-1.5 font-mono text-[11px] text-[#5C7688] dark:text-[#89A4B8] border-t border-[#D3E0E6] dark:border-[#1D3244] pt-3">
                <div>File: {selectedRel.filePath}</div>
                <div>Symbol: {selectedRel.symbolName}</div>
                <div>Lines: {selectedRel.startLine}–{selectedRel.endLine}</div>
                <div>Confidence: {(selectedRel.confidence * 100).toFixed(0)}%</div>
                <div>
                  Status:{' '}
                  <span className={selectedRel.contradicts ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                    {selectedRel.contradicts
                      ? 'Contradicts across layers'
                      : selectedRel.supported
                      ? 'Evidence supported'
                      : 'Unsupported'}
                  </span>
                </div>
              </div>
            </div>
          ) : selectedEntity ? (
            <div className="space-y-4 text-xs">
              <div>
                <div className="font-mono text-[11px] text-[#5C7688] dark:text-[#89A4B8]">
                  {selectedEntity.entityType} · {selectedEntity.layer}
                </div>
                <div className="font-display text-base font-semibold text-[#0B1722] dark:text-white mt-0.5">
                  {selectedEntity.name}
                </div>
                <div className="font-mono text-[11px] text-[#5C7688] dark:text-[#89A4B8] mt-1">
                  {selectedEntity.filePath}:{selectedEntity.startLine}-{selectedEntity.endLine}
                </div>
              </div>

              <div className="border-t border-[#D3E0E6] dark:border-[#1D3244] pt-4 space-y-2.5">
                <div className="font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  Connected Edges ({connectedRels.length})
                </div>
                <div className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
                  {connectedRels.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        setSelectedRelId(r.id);
                        setSelectedEntityId(null);
                      }}
                      className="w-full py-2.5 text-left hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/60 px-2 -mx-2 rounded cursor-pointer space-y-1 transition-colors"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className={r.contradicts || !r.supported ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-teal-700 dark:text-teal-400'}>
                          {r.relationshipType}
                        </span>
                        <span className="text-[#5C7688] tabular-nums">{(r.confidence * 100).toFixed(0)}%</span>
                      </div>
                      <p className="text-[#486274] dark:text-[#89A4B8]">{r.explanation}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <div className="w-10 h-10 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333] flex items-center justify-center mx-auto">
                <Network className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              </div>
              <p className="text-xs text-[#5C7688] dark:text-[#89A4B8] leading-relaxed">
                Click any entity node or edge in the topology map to inspect its source file, symbol range, and consistency state.
              </p>
              <div className="pt-1 font-mono tabular-nums text-[11px] text-[#486274] dark:text-[#9BB3C4]">
                {safeEntities.length} Nodes · {safeRelationships.length} Edges ·{' '}
                {safeRelationships.filter((r) => r.contradicts || !r.supported).length} Conflicts
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
