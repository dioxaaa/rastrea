import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';

interface HelpTipProps {
  title: string;
  description: string;
  align?: 'left' | 'right';
}

export const HelpTip: React.FC<HelpTipProps> = ({
  title,
  description,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-label={`How ${title} works`}
        aria-expanded={open}
        title={`How ${title} works`}
        className={`w-5 h-5 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
          open
            ? 'bg-teal-700 text-white'
            : 'text-[#6A8396] hover:text-teal-700 dark:text-[#7E99AD] dark:hover:text-teal-300 hover:bg-[#EBF2F5] dark:hover:bg-[#132333]'
        }`}
      >
        <AlertCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={title}
          className={`absolute top-full mt-2 w-64 sm:w-72 rounded-lg border border-[#D3E0E6] dark:border-[#1D3244] bg-white dark:bg-[#0D1824] p-3 shadow-lg z-50 text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-semibold text-[#0B1722] dark:text-[#EFF6F8]">
              {title}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close help"
              className="text-[#6A8396] hover:text-[#0B1722] dark:hover:text-[#EFF6F8] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs text-[#486274] dark:text-[#9BB3C4] leading-relaxed font-normal">
            {description}
          </p>
        </div>
      )}
    </div>
  );
};
