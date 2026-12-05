import React, { useMemo, useState } from 'react';
import { ShieldBan, ScrollText, CheckCircle2, XCircle, Activity } from 'lucide-react';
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
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] flex items-center justify-center shrink-0 mt-0.5">
            <ScrollText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-zinc-950 dark:text-white">
              Audit Logs
            </h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Record of scans, approvals, tests, and blocked actions.
            </p>
          </div>
        </div>
        <button
          onClick={() => handleSafetyProbe('push_branch')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <ShieldBan className="w-3.5 h-3.5" />
          Test Guard (push_branch)
        </button>
      </div>

      {probeMsg && (
        <div className="p-3 text-xs rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
          <strong>PermissionGuard Result:</strong> {probeMsg}
        </div>
      )}

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden">
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2.5 items-center bg-zinc-50/70 dark:bg-zinc-900/40">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter actor, action, or details..."
            className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 w-64 focus:outline-none focus:border-blue-500"
          />
          <select
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100"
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
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-3 font-medium">Actor</th>
                <th className="py-2.5 px-3 font-medium">Action</th>
                <th className="py-2.5 px-3 font-medium">Decision</th>
                <th className="py-2.5 px-4 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-zinc-500">
                    No matching audit log entries.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-zinc-900 dark:text-zinc-200 whitespace-nowrap">
                      {log.actor}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {log.actionType}
                    </td>
                    <td className="py-2.5 px-3 font-mono uppercase whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          log.decision === 'blocked'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : log.decision === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : log.decision === 'rejected'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {log.decision === 'blocked' ? (
                          <ShieldBan className="w-3 h-3" />
                        ) : log.decision === 'approved' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : log.decision === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Activity className="w-3 h-3" />
                        )}
                        {log.decision}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">{log.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
