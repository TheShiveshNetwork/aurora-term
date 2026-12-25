import type { ReactNode } from "react";

/** Shows `text` above its children while the mouse is on them. */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="group/tooltip relative inline-flex">
      {children}
      <div
        role="tooltip"
        className="absolute z-[999] bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-1 text-[11px] font-medium whitespace-nowrap rounded pointer-events-none bg-[#1E2430] text-[#E8EAF0] border border-white/[0.08] opacity-0 transition-opacity group-hover/tooltip:opacity-100 group-hover/tooltip:delay-200"
      >
        {text}
      </div>
    </div>
  );
}
