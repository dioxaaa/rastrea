import React, { useMemo, useState } from 'react';
import { ShieldBan } from 'lucide-react';
import { api } from '../lib/api';
import type { AuditLog } from '../../shared/types';

interface AuditLogsViewProps {
  logs: AuditLog[];
  onRefresh: () => Promise<void>;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs, onRefresh }) => {
  const [decisionFilter, setDecisionFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [probeMsg, setProbeMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (decisionFilter !== 'all' && l.decision !== decisionFilter) return false;
      if (
        q &&
        !l.actionType.toLowerCase().includes(q) &&
        !l.details.toLowerCase().includes(q) &&
        !l.actor.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, decisionFilter, search]);

  const handleSafetyProbe = async (action: string) => {
    setProbeMsg(null);
    try {
      await api.probeSafetyAction(action);
    } catch (err) {
      setProbeMsg(err instanceof Error ? err.message : String(err));
      await onRefresh();
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#D8E2EC] dark:border-[#1A2638] pb-6">
        <div>
          <h1 className="font-display text-3xl font-semibold text-slate-950 dark:text-white tracking-tight">
            Immutable Audit Ledger
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
            Chronological log of indexing snapshots, agent steps, human approval gates, test verifications, and blocked unsafe operations.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => handleSafetyProbe('push_branch')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer whitespace-nowrap transition-colors"
          >
            <ShieldBan className="w-3.5 h-3.5" />
            Test Safety Probe (push_branch)
          </button>
        </div>
      </div>

      {probeMsg && (
        <div className="p-3.5 text-xs rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
          <strong>PermissionGuard Enforcement Result:</strong> {probeMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-3 items-center pb-4 border-b border-[#D8E2EC]/70 dark:border-[#1A2638]/70">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search actor, action, or details..."
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100 w-64 focus:outline-none focus:border-teal-500"
        />
        <select
          value={decisionFilter}
          onChange={(e) => setDecisionFilter(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-md bg-white dark:bg-[#0B111B] border border-[#D8E2EC] dark:border-[#1E2B3E] text-slate-900 dark:text-slate-100"
        >
          <option value="all">All Decisions</option>
          <option value="allowed">Allowed</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#D8E2EC] dark:border-[#1A2638] text-slate-500 dark:text-slate-400">
              <th className="py-3 pr-4 font-medium">Timestamp</th>
              <th className="py-3 px-3 font-medium">Actor</th>
              <th className="py-3 px-3 font-medium">Action</th>
              <th className="py-3 px-3 font-medium">Decision</th>
              <th className="py-3 pl-4 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8E2EC] dark:divide-[#1A2638]">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-slate-100/50 dark:hover:bg-white/[0.02]">
                <td className="py-3 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                  {log.actor}
                </td>
                <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {log.actionType}
                </td>
                <td className="py-3 px-3 font-mono uppercase whitespace-nowrap">
                  <span
                    className={
                      log.decision === 'blocked'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : log.decision === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : log.decision === 'rejected'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500'
                    }
                  >
                    {log.decision}
                  </span>
                </td>
                <td className="py-3 pl-4 text-slate-600 dark:text-slate-400">{log.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
