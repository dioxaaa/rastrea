import React, { useEffect, useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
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

  const loadGraph = async (repoId: string) => {
    if (!repoId) return;
    const g = await api.getGraph(repoId);
    setEntities(g.entities);
    setRelationships(g.relationships);
    setSelectedEntityId(null);
    setSelectedRelId(null);
  };

  useEffect(() => {
    loadGraph(selectedRepoId);
  }, [selectedRepoId]);

  const handleRebuild = async () => {
    if (!selectedRepoId) return;
    setRebuilding(true);
    try {
      const g = await api.buildGraph(selectedRepoId);
      setEntities(g.entities);
      setRelationships(g.relationships);
    } finally {
      setRebuilding(false);
    }
  };

  const filteredRelationships = useMemo(() => {
    return relationships.filter((r) => !onlyContradictions || r.contradicts || !r.supported);
  }, [relationships, onlyContradictions]);

  const filteredEntities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entities.filter((e) => {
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
  }, [entities, layerFilter, search, onlyContradictions, filteredRelationships]);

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

  const selectedEntity = entities.find((e) => e.id === selectedEntityId) || null;
  const selectedRel = relationships.find((r) => r.id === selectedRelId) || null;

  const connectedRels = useMemo(() => {
    if (!selectedEntityId) return [];
    return relationships.filter(
      (r) => r.sourceEntityId === selectedEntityId || r.targetEntityId === selectedEntityId
    );
  }, [selectedEntityId, relationships]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Authorization Relationship Graph
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Interactive evidence-backed topology linking roles, UI actions, backend routes, database policies, and regression tests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRepoId}
            onChange={(e) => onSelectRepo(e.target.value)}
            className="px-3 py-2 text-xs rounded-md bg-white dark:bg-[#0D141F] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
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
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            Rebuild Graph
          </button>
        </div>
      </div>

      {/* Filter & Graph Controls */}
      <div className="bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search node or file..."
            className="px-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 w-52"
          />
          <select
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#080D14] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Layers</option>
            <option value="auth_service">Roles & Auth</option>
            <option value="frontend">Frontend UI</option>
            <option value="middleware">Middleware</option>
            <option value="backend">Backend API</option>
            <option value="database">Database & RLS</option>
            <option value="test">Tests</option>
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyContradictions}
              onChange={(e) => setOnlyContradictions(e.target.checked)}
              className="rounded border-slate-400"
            />
            Contradictions & Unsupported Only
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-500 w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))}
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Interactive Graph Canvas */}
        <div
          className="xl:col-span-8 bg-white dark:bg-[#0A1018] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg overflow-hidden relative select-none"
          style={{ height: 540 }}
          onMouseDown={(e) => setDragging({ startX: e.clientX - pan.x, startY: e.clientY - pan.y })}
          onMouseMove={(e) => {
            if (dragging) {
              setPan({ x: e.clientX - dragging.startX, y: e.clientY - dragging.startY });
            }
          }}
          onMouseUp={() => setDragging(null)}
          onMouseLeave={() => setDragging(null)}
        >
          <svg className="w-full h-full cursor-grab active:cursor-grabbing" viewBox="0 0 1240 540">
            <defs>
              <marker id="arrow-ok" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#14B8A6" />
              </marker>
              <marker id="arrow-bad" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#DC2626" />
              </marker>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Column Headers */}
              {LAYER_LABELS.map((col) => {
                const x = LAYER_COLUMNS[col.layer];
                return (
                  <g key={col.layer}>
                    <line
                      x1={x}
                      y1={42}
                      x2={x}
                      y2={520}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800/70"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={x}
                      y={26}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[11px] font-semibold"
                    >
                      {col.label}
                    </text>
                  </g>
                );
              })}

              {/* Edges */}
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
                      stroke={isConflict ? '#DC2626' : isHighlighted ? '#14B8A6' : '#64748B'}
                      strokeWidth={isSelected ? 3 : isHighlighted ? 2.2 : 1.4}
                      strokeOpacity={selectedEntityId && !isHighlighted ? 0.25 : 0.85}
                      strokeDasharray={isConflict ? '6 4' : undefined}
                      markerEnd={isConflict ? 'url(#arrow-bad)' : 'url(#arrow-ok)'}
                    />
                  </g>
                );
              })}

              {/* Nodes */}
              {filteredEntities.map((ent) => {
                const pos = positions.get(ent.id);
                if (!pos) return null;
                const isSelected = ent.id === selectedEntityId;
                const hasConflict = relationships.some(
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
                          ? 'fill-teal-600 stroke-teal-400'
                          : hasConflict
                          ? 'fill-red-950/60 dark:fill-red-950/50 stroke-red-500'
                          : 'fill-slate-100 dark:fill-[#161F30] stroke-slate-300 dark:stroke-slate-700'
                      }
                      strokeWidth={isSelected ? 2 : 1.2}
                    />
                    <text
                      x={10}
                      y={18}
                      className={`text-[10px] font-mono ${
                        isSelected ? 'fill-teal-100' : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {ent.entityType}
                    </text>
                    <text
                      x={10}
                      y={35}
                      className={`text-[11px] font-medium ${
                        isSelected ? 'fill-white' : 'fill-slate-900 dark:fill-slate-100'
                      }`}
                    >
                      {ent.name.length > 20 ? `${ent.name.slice(0, 19)}…` : ent.name}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded bg-white/90 dark:bg-[#0D141F]/90 border border-[#DCE4EC] dark:border-[#1B2638] text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-4">
            <span>Solid Blue: Evidence-supported relationship</span>
            <span>Dashed Red: Contradiction or missing guard</span>
          </div>
        </div>

        {/* Evidence Inspector Drawer */}
        <div className="xl:col-span-4 bg-white dark:bg-[#0D141F] border border-[#DCE4EC] dark:border-[#1B2638] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 border-b border-[#DCE4EC] dark:border-[#1B2638] pb-3">
            Graph Evidence Inspector
          </h2>

          {selectedRel ? (
            <div className="space-y-3 text-xs">
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {selectedRel.relationshipType}
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedRel.explanation}
              </p>
              <div className="space-y-1 font-mono text-[11px] text-slate-500 border-t border-[#DCE4EC] dark:border-[#1B2638] pt-3">
                <div>File: {selectedRel.filePath}</div>
                <div>Symbol: {selectedRel.symbolName}</div>
                <div>Lines: {selectedRel.startLine}–{selectedRel.endLine}</div>
                <div>Confidence: {(selectedRel.confidence * 100).toFixed(0)}%</div>
                <div>
                  Status:{' '}
                  <span className={selectedRel.contradicts ? 'text-red-500 font-semibold' : 'text-emerald-500'}>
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
                <div className="font-mono text-[11px] text-slate-500">{selectedEntity.entityType} · {selectedEntity.layer}</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedEntity.name}
                </div>
                <div className="font-mono text-[11px] text-slate-500 mt-1">
                  {selectedEntity.filePath}:{selectedEntity.startLine}-{selectedEntity.endLine}
                </div>
              </div>

              <div className="border-t border-[#DCE4EC] dark:border-[#1B2638] pt-3 space-y-2">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Connected Relationships ({connectedRels.length})
                </div>
                {connectedRels.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => {
                      setSelectedRelId(r.id);
                      setSelectedEntityId(null);
                    }}
                    className="p-2.5 rounded border border-[#DCE4EC] dark:border-[#1B2638] hover:border-teal-500 cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className={r.contradicts || !r.supported ? 'text-red-500 font-semibold' : 'text-teal-500'}>
                        {r.relationshipType}
                      </span>
                      <span className="text-slate-500">{(r.confidence * 100).toFixed(0)}%</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{r.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>Click any node or edge in the authorization graph to inspect its file location, symbol, line range, and cross-layer consistency status.</p>
              <div className="pt-2 font-mono tabular-nums text-[11px]">
                Nodes: {entities.length} · Edges: {relationships.length} · Contradictions:{' '}
                {relationships.filter((r) => r.contradicts || !r.supported).length}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
