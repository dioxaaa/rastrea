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
          <div className="w-9 h-9 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] flex items-center justify-center shrink-0 mt-0.5">
            <ScrollText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              Audit Logs
            </h1>
            <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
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

      <div className="rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] overflow-hidden">
        <div className="p-3 border-b border-[#D3E0E6] dark:border-[#1D3244] flex flex-wrap gap-2.5 items-center bg-[#F7FAFB] dark:bg-[#132333]/65">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter actor, action, or details..."
            className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] placeholder:text-[#6A8396] w-64 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
          />
          <select
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#08111A] border border-[#D3E0E6] dark:border-[#1D3244] text-[#0B1722] dark:text-[#EFF6F8] focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
              <tr className="border-b border-[#D3E0E6] dark:border-[#1D3244] text-[#5C7688] dark:text-[#89A4B8]">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-3 font-medium">Actor</th>
                <th className="py-2.5 px-3 font-medium">Action</th>
                <th className="py-2.5 px-3 font-medium">Decision</th>
                <th className="py-2.5 px-4 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D3E0E6] dark:divide-[#1D3244]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-[#5C7688] dark:text-[#89A4B8]">
                    No matching audit log entries.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F7FAFB] dark:hover:bg-[#132333]/50 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#5C7688] dark:text-[#7E99AD] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#0B1722] dark:text-[#EFF6F8] whitespace-nowrap">
                      {log.actor}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#486274] dark:text-[#B9CBD6] whitespace-nowrap">
                      {log.actionType}
                    </td>
                    <td className="py-2.5 px-3 font-mono uppercase whitespace-nowrap">
                      <span
                        className={`decision-badge font-mono uppercase ${
                          log.decision === 'blocked'
                            ? 'decision-blocked'
                            : log.decision === 'allowed'
                            ? 'decision-allowed'
                            : log.decision === 'approved'
                            ? 'decision-approved'
                            : log.decision === 'rejected'
                            ? 'decision-rejected'
                            : 'decision-neutral'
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
                    <td className="py-2.5 px-4 text-[#486274] dark:text-[#89A4B8]">{log.details}</td>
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
