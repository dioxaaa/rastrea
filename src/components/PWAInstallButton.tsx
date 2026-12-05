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
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install RASTREA for offline access"
      >
        <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        Install App
      </button>
    );
  }

  if (isIOS || alwaysShowGuideFallback) {
    return (
      <>
        <button
          onClick={() => setShowGuide(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isIOS ? 'Install on iOS' : 'Run Offline'}
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 space-y-4 shadow-xl">
              <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                Install RASTREA Offline
              </h3>
              {isIOS ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                  2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
                  3. Launch RASTREA offline from your home screen.
                </p>
              ) : (
                <div className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2 leading-relaxed">
                  <p>
                    Use your browser&apos;s address bar <strong>Install</strong> icon, or run the standalone local server:
                  </p>
                  <pre className="p-2.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] overflow-x-auto text-zinc-800 dark:text-zinc-200">
                    ./run-local.sh
                  </pre>
                </div>
              )}
              <button
                onClick={() => setShowGuide(false)}
                className="w-full py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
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
