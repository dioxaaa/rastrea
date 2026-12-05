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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060E16]/65"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-it-works-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[#D3E0E6] dark:border-[#1D3244] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rastrea-mark-badge w-10 h-10 rounded-lg flex items-center justify-center shrink-0">
              <img src="/rastrea-mark.svg" alt="" aria-hidden="true" className="w-9 h-9 select-none" draggable={false} />
            </div>
            <div>
              <h2
                id="how-it-works-title"
                className="font-display text-base font-semibold text-[#0B1722] dark:text-[#EFF6F8]"
              >
                How RASTREA Works
              </h2>
              <p className="text-xs text-[#486274] dark:text-[#89A4B8] mt-0.5">
                Check that your app enforces the same permissions everywhere—from buttons to APIs to the database—in four simple steps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-md text-[#6A8396] hover:text-[#0B1722] dark:hover:text-[#EFF6F8] hover:bg-[#EBF2F5] dark:hover:bg-[#132333] cursor-pointer shrink-0"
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
                  className="p-3.5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333]/50 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                        Step {item.step}
                      </span>
                      <Icon className="w-4 h-4 text-[#6A8396] dark:text-[#7E99AD]" />
                    </div>
                    <div className="text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                      {item.title}
                    </div>
                    <p className="text-xs text-[#486274] dark:text-[#9BB3C4] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(item.tab);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline self-start cursor-pointer"
                  >
                    {item.actionLabel}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-3.5 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#08111A]/60 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-[#486274] dark:text-[#9BB3C4] leading-relaxed">
              <span className="font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                Look for the{' '}
                <AlertCircle className="w-3.5 h-3.5 inline-block text-teal-700 dark:text-teal-400 -mt-0.5 mx-0.5" />{' '}
                icon anywhere in the app:
              </span>{' '}
              Click any{' '}
              <span className="font-mono text-[#0B1722] dark:text-[#EFF6F8]">!</span>{' '}
              icon beside a chart or section title for a quick plain-language explanation, or use the top search bar (<span className="font-mono">/</span>) to jump directly to any repository, finding, or audit.
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#D3E0E6] dark:border-[#1D3244] bg-[#F7FAFB] dark:bg-[#132333]/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onNavigate('repairs');
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#486274] dark:text-[#9BB3C4] hover:text-[#0B1722] dark:hover:text-white cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            Go to Repairs &amp; Approvals
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
