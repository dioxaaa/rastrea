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
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#D3E0E6] dark:border-[#1D3244] bg-[#EBF2F5] dark:bg-[#132333] hover:bg-[#DFEAEE] dark:hover:bg-[#192E42] text-[#0B1722] dark:text-[#EFF6F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install RASTREA for offline access"
      >
        <Download className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
        Install App
      </button>
    );
  }

  if (isIOS || alwaysShowGuideFallback) {
    return (
      <>
        <button
          onClick={() => setShowGuide(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-white/20 bg-[#08111A]/85 hover:bg-[#0D1824] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-teal-300" />
          {isIOS ? 'Install on iOS' : 'Run Offline'}
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060E16]/70 p-4">
            <div className="w-full max-w-md rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-6 space-y-4 shadow-xl">
              <div className="flex items-center gap-3">
                <span className="rastrea-mark-badge w-10 h-10 rounded-lg flex items-center justify-center shrink-0">
                  <img src="/rastrea-mark.svg" alt="" aria-hidden="true" className="w-9 h-9 select-none" draggable={false} />
                </span>
                <h3 className="text-base font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
                  Install RASTREA Offline
                </h3>
              </div>
              {isIOS ? (
                <p className="text-xs text-[#486274] dark:text-[#9BB3C4] leading-relaxed">
                  1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                  2. Scroll down and select <strong>Add to Home Screen</strong>.<br />
                  3. Launch RASTREA offline from your home screen.
                </p>
              ) : (
                <div className="text-xs text-[#486274] dark:text-[#9BB3C4] space-y-2 leading-relaxed">
                  <p>
                    Use your browser&apos;s address bar <strong>Install</strong> icon, or run the standalone local server:
                  </p>
                  <pre className="p-2.5 rounded-md bg-[#060E16] border border-[#1D3244] font-mono text-[11px] overflow-x-auto text-[#DCE9F0]">
                    ./run-local.sh
                  </pre>
                </div>
              )}
              <button
                onClick={() => setShowGuide(false)}
                className="w-full py-2 text-xs font-medium rounded-md bg-teal-700 hover:bg-teal-800 text-white cursor-pointer transition-colors"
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
