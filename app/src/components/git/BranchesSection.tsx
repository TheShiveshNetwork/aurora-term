import { useState } from "react";
import { ExternalLink, GitBranch, GitFork, GitMerge, MoreVertical, Pencil, Plus, Trash2, Upload } from "lucide-react";
import type { GitBranchInfo } from "../../lib/ipc";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../ui/MenuView";
import type { BranchDialogRequest } from "./BranchDialog";
import { BranchRow } from "./BranchRow";
import { findMainBranch } from "./branchSelection";
import { SectionHeader } from "./SectionHeader";
import type { GitActions } from "./useGitActions";

interface BranchesSectionProps {
  /** `null` while they are loading. */
  branches: GitBranchInfo[] | null;
  currentBranch: string;
  selected: string[];
  actions: GitActions;
  onToggle: (name: string) => void;
  onCheckout: () => void;
  onDialog: (request: BranchDialogRequest) => void;
}

export function BranchesSection({
  branches,
  currentBranch,
  selected,
  actions,
  onToggle,
  onCheckout,
  onDialog,
}: BranchesSectionProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [target, setTarget] = useState<{ x: number; y: number; branch: GitBranchInfo } | null>(null);

  const local = branches?.filter((branch) => !branch.is_remote) ?? [];
  const remote = branches?.filter((branch) => branch.is_remote) ?? [];
  const upstream = local.find((branch) => branch.current)?.remote;

  const fromMenu = (action: () => void) => () => {
    setIsMenuOpen(false);
    action();
  };
  const onTarget = (action: (branch: GitBranchInfo) => void) => () => {
    setTarget(null);
    if (target) action(target.branch);
  };

  return (
    <>
      <SectionHeader label="Branches" count={branches && local.length}>
        <div className="relative normal-case tracking-normal font-normal">
          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="p-0.5 rounded cursor-pointer text-white/30 hover:bg-white/5 transition-colors"
            title="Branch actions"
          >
            <MoreVertical size={13} />
          </button>
          <MenuView variant="secondary" open={isMenuOpen} onClose={() => setIsMenuOpen(false)} className="absolute right-0 top-full">
            <MenuViewItem variant="secondary" onClick={fromMenu(onCheckout)} icon={<GitBranch size={12} />}>
              Checkout to
            </MenuViewItem>
            <MenuViewSeparator />
            <MenuViewItem
              variant="secondary"
              onClick={fromMenu(() => onDialog({ kind: "merge", branch: "" }))}
              icon={<GitMerge size={12} />}
            >
              Merge
            </MenuViewItem>
            <MenuViewItem
              variant="secondary"
              onClick={fromMenu(() => onDialog({ kind: "rebase", branch: findMainBranch(branches ?? []) ?? "" }))}
              icon={<GitFork size={12} />}
            >
              Rebase branch
            </MenuViewItem>
            <MenuViewSeparator />
            <MenuViewItem
              variant="secondary"
              onClick={fromMenu(() => onDialog({ kind: "create", branch: currentBranch }))}
              icon={<Plus size={12} />}
            >
              Create branch
            </MenuViewItem>
            <MenuViewSeparator />
            <MenuViewItem
              variant="secondary"
              disabled={!upstream}
              onClick={fromMenu(() => upstream && onDialog({ kind: "rename-remote", branch: upstream }))}
              icon={<ExternalLink size={12} />}
            >
              Rename remote branch
            </MenuViewItem>
          </MenuView>
        </div>
      </SectionHeader>

      <div className="flex-1 min-h-0 overflow-y-auto px-1.5 py-1">
        {!branches && (
          <div className="flex items-center justify-center h-full">
            <LoadingSpinner size={14} inline />
          </div>
        )}
        {branches && local.length === 0 && <div className="px-1.5 py-2 text-[11px] text-white/25">No local branches</div>}
        {local.map((branch) => (
          <BranchRow
            key={branch.name}
            branch={branch}
            isSelected={selected.includes(branch.name)}
            onToggle={branch.current ? undefined : () => onToggle(branch.name)}
            onContextMenu={(event) => {
              event.preventDefault();
              setTarget({ x: event.clientX, y: event.clientY, branch });
            }}
          />
        ))}
        {remote.length > 0 && (
          <div className="px-1.5 pt-2.5 pb-1 text-[9px] font-semibold uppercase tracking-wider text-white/25">Remotes</div>
        )}
        {remote.map((branch) => (
          <BranchRow
            key={branch.name}
            branch={branch}
            isSelected={selected.includes(branch.name)}
            onToggle={() => onToggle(branch.name)}
          />
        ))}
      </div>

      {target && (
        <MenuView variant="rightclick" open onClose={() => setTarget(null)} anchorX={target.x} anchorY={target.y}>
          {!target.branch.current && (
            <>
              <MenuViewItem
                variant="rightclick"
                onClick={onTarget(({ name }) => onDialog({ kind: "merge", branch: name }))}
                icon={<GitMerge size={12} />}
              >
                Merge into current
              </MenuViewItem>
              <MenuViewItem
                variant="rightclick"
                onClick={onTarget(({ name }) => void actions.rebaseOnto(name, currentBranch))}
                icon={<GitFork size={12} />}
              >
                Rebase onto current
              </MenuViewItem>
              <MenuViewSeparator />
            </>
          )}
          <MenuViewItem
            variant="rightclick"
            onClick={onTarget(({ name }) => onDialog({ kind: "rename", branch: name }))}
            icon={<Pencil size={12} />}
          >
            Rename
          </MenuViewItem>
          {!target.branch.current && (
            <MenuViewItem
              variant="rightclick"
              onClick={onTarget(({ name }) => onDialog({ kind: "delete", branch: name }))}
              icon={<Trash2 size={12} />}
            >
              Delete
            </MenuViewItem>
          )}
          <MenuViewSeparator />
          <MenuViewItem
            variant="rightclick"
            onClick={onTarget(({ name }) => void actions.push(name))}
            icon={<Upload size={12} />}
          >
            Publish
          </MenuViewItem>
          {target.branch.remote && (
            <MenuViewItem
              variant="rightclick"
              onClick={onTarget(({ remote }) => remote && onDialog({ kind: "rename-remote", branch: remote }))}
              icon={<ExternalLink size={12} />}
            >
              Rename remote
            </MenuViewItem>
          )}
        </MenuView>
      )}
    </>
  );
}
