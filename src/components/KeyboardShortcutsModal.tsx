import React, { useEffect } from 'react';
import { Keyboard, X, ArrowRight } from 'lucide-react';

export interface ShortcutItem {
  keys: string[];
  label: string;
  description: string;
  actionId: string;
}

export interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  onTriggerAction: (actionId: string) => void;
}

const IS_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl';

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation',
    items: [
      {
        keys: ['O'],
        label: 'Overview',
        description: 'Open security posture dashboard',
        actionId: 'nav:overview',
      },
      {
        keys: ['R'],
        label: 'Repositories',
        description: 'Manage and index codebases',
        actionId: 'nav:repositories',
      },
      {
        keys: ['I'],
        label: 'Investigations',
        description: 'Run or inspect security audits',
        actionId: 'nav:investigations',
      },
      {
        keys: ['G'],
        label: 'Topology (Graph View)',
        description: 'Explore cross-layer authorization graph',
        actionId: 'nav:graph',
      },
      {
        keys: ['F'],
        label: 'Findings',
        description: 'Review detected permission gaps',
        actionId: 'nav:findings',
      },
      {
        keys: ['P'],
        label: 'Repairs & Approvals',
        description: 'Inspect and approve code patches',
        actionId: 'nav:repairs',
      },
      {
        keys: ['V'],
        label: 'Verification',
        description: 'View isolated sandbox test runs',
        actionId: 'nav:verification',
      },
      {
        keys: ['A'],
        label: 'Audit Logs',
        description: 'Inspect action and guard history',
        actionId: 'nav:audit',
      },
      {
        keys: ['S'],
        label: 'Settings',
        description: 'Runtime, SIE vectors, and offline cache',
        actionId: 'nav:settings',
      },
    ],
  },
  {
    title: 'Search & Quick Actions',
    items: [
      {
        keys: [MOD_KEY, 'K'],
        label: 'Global Search',
        description: 'Find repos, findings, or audits by name or ID',
        actionId: 'action:search',
      },
      {
        keys: ['/'],
        label: 'Quick Search',
        description: 'Alternate shortcut to focus header search',
        actionId: 'action:search',
      },
      {
        keys: ['N'],
        label: 'New Audit',
        description: 'Jump to launch a new investigation',
        actionId: 'nav:investigations',
      },
      {
        keys: ['T'],
        label: 'Toggle Theme',
        description: 'Switch between dark and light mode',
        actionId: 'action:theme',
      },
      {
        keys: ['!'],
        label: 'How It Works',
        description: 'Open the 4-step quick guide',
        actionId: 'action:help',
      },
      {
        keys: ['?'],
        label: 'Keyboard Shortcuts',
        description: 'Toggle this shortcuts reference',
        actionId: 'action:shortcuts',
      },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
  onTriggerAction,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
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
      aria-labelledby="keyboard-shortcuts-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] shadow-xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h2
                id="keyboard-shortcuts-title"
                className="font-display text-base font-semibold text-zinc-950 dark:text-white"
              >
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Press a key anywhere outside text inputs, or click a row to jump.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 px-1">
                {group.title}
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden bg-zinc-50/50 dark:bg-zinc-900/30">
                {group.items.map((item) => (
                  <button
                    key={`${group.title}-${item.label}`}
                    type="button"
                    onClick={() => {
                      onTriggerAction(item.actionId);
                    }}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                        <span className="truncate">{item.label}</span>
                        <ArrowRight className="w-3 h-3 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {item.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={`${k}-${idx}`}>
                          {idx > 0 && (
                            <span className="text-[10px] text-zinc-400" aria-hidden="true">
                              +
                            </span>
                          )}
                          <kbd className="min-w-[22px] h-5 px-1.5 inline-flex items-center justify-center rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            Press <kbd className="font-mono px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300">?</kbd> anytime to open or close
          </span>
          <span>
            <kbd className="font-mono px-1 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300">Esc</kbd> to dismiss
          </span>
        </div>
      </div>
    </div>
  );
};
