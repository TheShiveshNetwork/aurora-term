import type { MouseEvent } from "react";
import { Circle, GitBranch } from "lucide-react";
import type { GitBranchInfo } from "../../lib/ipc";

interface BranchRowProps {
  branch: GitBranchInfo;
  isSelected: boolean;
  /** Not given for the current branch, which is always in the graph. */
  onToggle?: () => void;
  onContextMenu?: (event: MouseEvent) => void;
}

export function BranchRow({ branch, isSelected, onToggle, onContextMenu }: BranchRowProps) {
  return (
    <div
      className="flex items-center gap-2 w-full text-xs px-2.5 py-1.5 rounded-md cursor-pointer transition-colors select-none hover:bg-white/[0.05] text-on-surface-variant"
      onClick={onToggle}
      onContextMenu={onContextMenu}
    >
      <span className="shrink-0 flex items-center justify-center w-3.5">
        {isSelected ? <span className="w-2.5 h-2.5 rounded-full bg-current" /> : <Circle size={13} />}
      </span>
      <GitBranch size={12} className="shrink-0" />
      <span className="truncate flex-1 font-medium">{branch.name}</span>
      {branch.current ? (
        <span className="text-[9px] tracking-wide px-1.5 py-0.5 rounded-full bg-primary/20 text-primary font-semibold">
          current
        </span>
      ) : (
        <div className="flex items-center gap-1 shrink-0 text-[10px] leading-none font-medium">
          {branch.ahead > 0 && (
            <span className="px-1 py-0.5 rounded bg-[rgba(80,227,194,0.14)] text-[#50E3C2]">↑{branch.ahead}</span>
          )}
          {branch.behind > 0 && (
            <span className="px-1 py-0.5 rounded bg-error-container text-error">↓{branch.behind}</span>
          )}
        </div>
      )}
    </div>
  );
}
