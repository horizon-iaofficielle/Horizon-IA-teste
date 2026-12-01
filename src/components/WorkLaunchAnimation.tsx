import React from 'react';
import { ChatLogo } from './ChatLogo';

export const WorkLaunchAnimation: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center pointer-events-none select-none animate-work-backdrop bg-white/92 dark:bg-[#141414]/94 backdrop-blur-md"
    >
      {/* Desktop Computer Assembly */}
      <div className="relative flex flex-col items-center animate-work-computer">
        {/* Monitor Outer Bezel */}
        <div className="relative w-[264px] sm:w-[320px] aspect-[16/10] rounded-2xl p-2 sm:p-2.5 bg-[#1B1B1B] dark:bg-[#242424] border border-black/20 dark:border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.28)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col">
          {/* Top Webcam Dot */}
          <div className="w-1.5 h-1.5 rounded-full bg-white/20 mx-auto mb-1.5 shrink-0" />

          {/* Screen Display Panel */}
          <div className="relative flex-1 rounded-[10px] overflow-hidden bg-[#101010] border border-white/[0.06] flex flex-col">
            {/* Screen Power-On Illumination Layer */}
            <div className="absolute inset-0 bg-gradient-to-br from-white via-[#FAFAFA] to-[#F3F3F3] dark:from-[#1A1A1A] dark:via-[#191919] dark:to-[#121212] animate-work-screen-wake flex flex-col">
              {/* Subtle Light Sweep Across Monitor Glass */}
              <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#D97757]/15 to-transparent -skew-x-12 animate-work-scan pointer-events-none" />

              {/* Mini Horizon Work Tab Bar Inside Monitor */}
              <div className="h-6 px-2.5 bg-[#EFEFEF] dark:bg-[#141414] border-b border-black/[0.07] dark:border-white/[0.07] flex items-center justify-between shrink-0">
                <div className="h-4 px-2 rounded-t bg-white dark:bg-[#1A1A1A] border-t-2 border-t-[#D97757] flex items-center gap-1.5">
                  <ChatLogo className="w-2.5 h-2.5 text-[#D97757]" />
                  <span className="text-[9px] font-semibold text-[#0D0D0D] dark:text-[#ECECEC] tracking-tight">
                    Horizon Work
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-4 h-1.5 rounded-full bg-black/10 dark:bg-white/15" />
                  <span className="w-4 h-1.5 rounded-full bg-black/10 dark:bg-white/15" />
                </div>
              </div>

              {/* Mini Workspace Content Inside Monitor */}
              <div className="flex-1 p-3 flex flex-col justify-between">
                <div className="flex items-center gap-2 animate-work-row-1">
                  <div className="w-6 h-6 rounded-lg bg-[#D97757]/15 border border-[#D97757]/30 flex items-center justify-center shrink-0">
                    <ChatLogo className="w-3.5 h-3.5 text-[#D97757]" />
                  </div>
                  <div className="space-y-1 flex-1">
                    <div className="h-2 w-24 rounded-full bg-[#0D0D0D]/80 dark:bg-white/80" />
                    <div className="h-1.5 w-36 rounded-full bg-black/15 dark:bg-white/15" />
                  </div>
                </div>

                {/* Mini Agent & Dossier Cards */}
                <div className="grid grid-cols-2 gap-2 animate-work-row-2">
                  <div className="rounded-lg border border-black/[0.07] dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] p-2 space-y-1.5">
                    <div className="h-1.5 w-10 rounded-full bg-[#D97757]/75" />
                    <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10" />
                    <div className="h-1.5 w-3/4 rounded-full bg-black/10 dark:bg-white/10" />
                  </div>
                  <div className="rounded-lg border border-black/[0.07] dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] p-2 space-y-1.5">
                    <div className="h-1.5 w-12 rounded-full bg-black/30 dark:bg-white/30" />
                    <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10" />
                    <div className="h-1.5 w-2/3 rounded-full bg-black/10 dark:bg-white/10" />
                  </div>
                </div>

                {/* Mini Composer Bar Inside Monitor */}
                <div className="h-6 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-[#242424] px-2.5 flex items-center justify-between animate-work-row-3">
                  <div className="h-1.5 w-28 rounded-full bg-black/15 dark:bg-white/20" />
                  <div className="w-3.5 h-3.5 rounded-full bg-[#D97757]" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Monitor Neck & Base Stand */}
        <div className="w-12 sm:w-14 h-5 sm:h-6 bg-gradient-to-b from-[#2A2A2A] to-[#1D1D1D] dark:from-[#303030] dark:to-[#222222] border-x border-black/15 dark:border-white/10" />
        <div className="w-28 sm:w-32 h-2 rounded-full bg-gradient-to-r from-[#252525] via-[#3A3A3A] to-[#252525] dark:from-[#262626] dark:via-[#424242] dark:to-[#262626] shadow-[0_6px_18px_rgba(0,0,0,0.22)]" />
      </div>

      {/* Minimal Title */}
      <div className="mt-5 text-sm font-semibold tracking-tight text-[#0D0D0D] dark:text-[#ECECEC] animate-work-label">
        Horizon Work
      </div>
    </div>
  );
};
