import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { HANDLE_HEIGHT, HEADER_HEIGHT } from "./sectionHeights";
import type { SectionLayout } from "./useSectionLayout";

interface CollapsibleSectionProps {
  label: string;
  layout: SectionLayout;
  controls?: ReactNode;
  loading?: boolean;
  children: ReactNode;
}

export function CollapsibleSection({ label, layout, controls, loading = false, children }: CollapsibleSectionProps) {
  const { isOpen, onToggle, bodyHeight, fillsRest, onResizeStart } = layout;
  const Chevron = isOpen ? ChevronDown : ChevronRight;

  return (
    <div
      className={`flex flex-col group/section relative overflow-hidden border-t border-white/5 ${
        fillsRest ? "flex-1 min-h-0" : "shrink-0"
      }`}
    >
      <div
        className="flex items-center gap-1.5 px-3 cursor-pointer select-none shrink-0 text-[rgba(232,234,240,0.35)] hover:text-[rgba(232,234,240,0.65)]"
        style={{ height: HEADER_HEIGHT }}
        onClick={onToggle}
      >
        <div className="flex items-center gap-1.5 flex-1 min-w-0 pointer-events-none">
          <Chevron size={11} className="shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-[0.08em] truncate">{label}</span>
        </div>
        {isOpen && controls && (
          <div
            className="flex items-center gap-0.5 opacity-0 group-hover/section:opacity-100 transition-opacity"
            onClick={(event) => event.stopPropagation()}
          >
            {controls}
          </div>
        )}
        {loading && <RefreshCw size={10} className="animate-spin shrink-0 text-[#4F8CFF]" />}
      </div>

      {isOpen && (
        <div
          className={`min-h-0 overflow-x-hidden overflow-y-auto section-scroll ${fillsRest ? "flex-1" : "shrink-0"}`}
          style={fillsRest ? undefined : { height: bodyHeight }}
        >
          {children}
        </div>
      )}

      {onResizeStart && (
        <div
          onMouseDown={onResizeStart}
          className="shrink-0 cursor-row-resize z-10 transition-colors hover:bg-[rgba(79,140,255,0.25)]"
          style={{ height: HANDLE_HEIGHT }}
        />
      )}
    </div>
  );
}
