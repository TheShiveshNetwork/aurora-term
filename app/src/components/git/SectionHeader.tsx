import type { ReactNode } from "react";

interface SectionHeaderProps {
  label: string;
  /** `null` while it is loading. */
  count?: number | null;
  children?: ReactNode;
}

export function SectionHeader({ label, count, children }: SectionHeaderProps) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider select-none shrink-0 border-b border-outline-variant bg-surface-container-high text-on-surface-variant">
      <span>{label}</span>
      {count !== undefined && (
        <span className="text-[9px] px-1 rounded bg-surface-container-highest">{count ?? "…"}</span>
      )}
      <div className="flex-1" />
      {children}
    </div>
  );
}
