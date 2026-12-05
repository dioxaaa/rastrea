import React, { useEffect } from 'react';
import {
  AlertCircle,
  X,
  FolderGit2,
  SearchCode,
  ShieldAlert,
  Wrench,
  Terminal,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
}

const STEPS = [
  {
    step: '01',
    title: 'Pick or Add a Repository',
    description:
      'Start with one of the 3 built-in sample apps, paste a public Git URL, or upload a ZIP folder of your project.',
    tab: 'repositories',
    actionLabel: 'Open Repositories',
    icon: FolderGit2,
  },
  {
    step: '02',
    title: 'Run a Security Scan',
    description:
      'Click Audit on any repo (or Run Benchmark on Overview). RASTREA checks if your UI, API routes, roles, and database rules match.',
    tab: 'investigations',
    actionLabel: 'Open Investigations',
    icon: SearchCode,
  },
  {
    step: '03',
    title: 'Review Findings & Approve a Fix',
    description:
      'Open Findings to see exact risky code lines in plain English, generate a patch, and approve it in Repairs before anything is applied.',
    tab: 'findings',
    actionLabel: 'Open Findings',
    icon: ShieldAlert,
  },
  {
    step: '04',
    title: 'Verify Safely in a Sandbox',
    description:
      'Approved fixes are tested inside an isolated copy of your repository—your original files stay untouched until tests pass.',
    tab: 'verification',
    actionLabel: 'Open Verification',
    icon: Terminal,
  },
];

export const HowItWorksModal: React.FC<HowItWorksModalProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-it-works-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-md bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 mt-0.5">
              <AlertCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h2
                id="how-it-works-title"
                className="font-display text-base font-semibold text-zinc-950 dark:text-white"
              >
                How RASTREA Works
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Check that your app enforces the same permissions everywhere—from buttons to APIs to the database—in four simple steps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                        Step {item.step}
                      </span>
                      <Icon className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                    </div>
                    <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                      {item.title}
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(item.tab);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
                  >
                    {item.actionLabel}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/30 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                Look for the{' '}
                <AlertCircle className="w-3.5 h-3.5 inline-block text-blue-600 dark:text-blue-400 -mt-0.5 mx-0.5" />{' '}
                icon anywhere in the app:
              </span>{' '}
              Click any{' '}
              <span className="font-mono text-zinc-800 dark:text-zinc-200">!</span>{' '}
              icon beside a chart or section title for a quick plain-language explanation, or use the top search bar (<span className="font-mono">/</span>) to jump directly to any repository, finding, or audit.
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onNavigate('repairs');
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            Go to Repairs &amp; Approvals
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
