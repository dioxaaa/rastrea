import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  alwaysShowGuideFallback?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ alwaysShowGuideFallback = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-teal-500/40 bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install RASTREA as an offline desktop or mobile app"
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS || alwaysShowGuideFallback) {
    return (
      <>
        <button
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#121B28] text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isIOS ? 'Install on iOS' : 'Install / Run Offline'}
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-lg border border-[#DCE4EC] dark:border-[#1B2638] bg-white dark:bg-[#0D141F] p-6 space-y-4 shadow-2xl">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Install RASTREA Locally & Offline
              </h3>
              {isIOS ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                  2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
                  3. Launch RASTREA offline directly from your home screen.
                </p>
              ) : (
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
                  <p>
                    Use your browser&apos;s address bar <strong>Install RASTREA</strong> icon (outside iframe preview), or run the standalone Python 3.11 + SQLite server locally:
                  </p>
                  <pre className="p-2.5 rounded bg-slate-100 dark:bg-[#080D14] border border-[#DCE4EC] dark:border-[#1B2638] font-mono text-[11px] overflow-x-auto">
                    ./run-local.sh
                  </pre>
                </div>
              )}
              <button
                onClick={() => setShowGuide(false)}
                className="w-full py-2 text-xs font-medium rounded-md bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
