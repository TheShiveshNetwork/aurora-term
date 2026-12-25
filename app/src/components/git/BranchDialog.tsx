import { useState } from "react";
import type { GitBranchInfo } from "../../lib/ipc";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { SearchableSelect } from "../ui/SearchableSelect";
import type { GitActions } from "./useGitActions";

export interface BranchDialogRequest {
  kind: "merge" | "rebase" | "create" | "rename" | "rename-remote" | "delete";
  /** The branch it is about, or for the first three the one that is chosen at first. */
  branch: string;
}

interface BranchDialogProps {
  request: BranchDialogRequest;
  branches: GitBranchInfo[];
  currentBranch: string;
  actions: GitActions;
  onClose: () => void;
}

/** Mount it with a new `key` for each request, because its fields start from the request. */
export function BranchDialog({ request: { kind, branch }, branches, currentBranch, actions, onClose }: BranchDialogProps) {
  const [chosen, setChosen] = useState(branch);
  const [name, setName] = useState(kind === "rename" ? branch : "");
  const newName = name.trim();

  const texts = {
    merge: { title: "Merge Branch", description: `Merge a branch into ${currentBranch}`, confirm: "Merge" },
    rebase: { title: "Rebase Branch", description: `Rebase ${currentBranch} onto:`, confirm: "Rebase" },
    create: { title: "Create Branch", description: "Create a branch from:", confirm: "Create" },
    rename: { title: "Rename Branch", description: `Rename "${branch}" to:`, confirm: "Rename" },
    "rename-remote": { title: "Rename Remote Branch", description: `Rename "${branch}" to:`, confirm: "Rename" },
    delete: {
      title: "Delete Branch",
      description: `Delete branch "${branch}"? Commits that are only on this branch are lost.`,
      confirm: "Delete",
    },
  }[kind];

  const choosesBranch = kind === "merge" || kind === "rebase" || kind === "create";
  const asksName = kind === "create" || kind === "rename" || kind === "rename-remote";
  const isComplete = (!choosesBranch || chosen !== "") && (!asksName || newName !== "");

  const confirm = () => {
    if (!isComplete) return;
    onClose();
    switch (kind) {
      case "merge":
        return void actions.merge(chosen);
      case "rebase":
        return void actions.rebase(chosen);
      case "create":
        return void actions.createBranch(newName, chosen);
      case "rename":
        return void actions.renameBranch(branch, newName);
      case "rename-remote":
        return void actions.renameRemoteBranch(branch, newName);
      case "delete":
        return void actions.deleteBranch(branch);
    }
  };

  if (kind === "delete") {
    return (
      <ConfirmDialog
        open
        title={texts.title}
        description={texts.description}
        confirmLabel={texts.confirm}
        variant="danger"
        onConfirm={confirm}
        onCancel={onClose}
      />
    );
  }

  const options = branches
    .filter((other) => kind === "create" || other.name !== currentBranch)
    .map((other) => ({ id: other.name, label: other.name }));

  return (
    <Modal open onClose={onClose} onConfirm={confirm} title={texts.title} description={texts.description}>
      <div className="flex flex-col gap-3">
        {choosesBranch && (
          <SearchableSelect value={chosen} options={options} onChange={setChosen} placeholder="Select branch" className="w-full" />
        )}
        {asksName && <Input value={name} onChange={setName} placeholder="Branch name" />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={confirm} disabled={!isComplete}>
            {texts.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
