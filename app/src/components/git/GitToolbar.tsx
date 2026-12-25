import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, Loader, RefreshCw, Upload } from "lucide-react";
import type { GitBranchInfo } from "../../lib/ipc";
import { IconButton } from "../ui/IconButton";
import { SearchableSelect } from "../ui/SearchableSelect";
import type { GitActions, SyncAction } from "./useGitActions";

interface GitToolbarProps {
  branches: GitBranchInfo[] | null;
  current: GitBranchInfo | undefined;
  actions: GitActions;
  onRefresh: () => void;
}

export function GitToolbar({ branches, current, actions, onRefresh }: GitToolbarProps) {
  const ahead = current?.ahead ?? 0;
  const behind = current?.behind ?? 0;
  const hasUpstream = Boolean(current?.remote);
  const isInSync = hasUpstream && ahead === 0 && behind === 0;

  const syncButton = (action: SyncAction, label: string, icon: ReactNode, isDisabled: boolean, onClick: () => void) => (
    <button
      onClick={onClick}
      disabled={isDisabled || actions.syncing !== null}
      title={isDisabled && isInSync ? "Already in sync with origin" : undefined}
      className="flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer text-[rgba(232,234,240,0.5)] hover:bg-white/6 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {actions.syncing === action ? <Loader size={13} className="animate-spin" /> : icon} {label}
    </button>
  );

  return (
    <div className="flex items-center gap-2 px-3 h-10 shrink-0 border-b border-outline-variant">
      <SearchableSelect
        value={current?.name ?? ""}
        options={(branches ?? []).filter((branch) => !branch.is_remote).map(({ name }) => ({ id: name, label: name }))}
        onChange={actions.checkout}
        placeholder={branches ? "Select branch" : "Loading…"}
        className="w-[200px]"
      />

      {(ahead > 0 || behind > 0) && (
        <div className="flex items-center gap-1 text-[11px] px-2 py-1 rounded text-[rgba(232,234,240,0.4)] bg-white/[0.03]">
          {ahead > 0 && (
            <>
              <ArrowUp size={11} color="#50E3C2" />
              <span>{ahead}</span>
            </>
          )}
          {behind > 0 && (
            <>
              <ArrowDown size={11} className="text-error" />
              <span>{behind}</span>
            </>
          )}
        </div>
      )}

      <div className="w-px h-4 bg-white/6" />

      {syncButton("pull", "Pull", <Download size={13} />, !current || isInSync, () => current && actions.pull(current.name))}
      {/* A push without an upstream publishes the branch. */}
      {syncButton(
        "push",
        "Push",
        <Upload size={13} />,
        !current || (hasUpstream && ahead === 0),
        () => current && actions.push(current.name),
      )}
      {syncButton("fetch", "Fetch", <RefreshCw size={13} />, false, actions.fetch)}

      <div className="flex-1" />

      <IconButton title="Refresh" onClick={onRefresh}><RefreshCw size={13} /></IconButton>
    </div>
  );
}
