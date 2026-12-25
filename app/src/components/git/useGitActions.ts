import { useEffect, useRef, useState } from "react";
import { system } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";

const PRUNE_INTERVAL_MS = 60_000;

export type SyncAction = "pull" | "push" | "fetch";

interface UseGitActionsOptions {
  cwd: string;
  refresh: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

/** The commands of the git view. Each one shows its error and reloads what it changed. */
export function useGitActions({ cwd, refresh, refreshStatus }: UseGitActionsOptions) {
  const [syncing, setSyncing] = useState<SyncAction | null>(null);

  const run = async (action: () => Promise<unknown>, reload = refresh): Promise<boolean> => {
    let succeeded = true;
    try {
      await action();
    } catch (err) {
      notifyError(err);
      succeeded = false;
    }
    // Also after a failure: a merge that stops at a conflict changed a lot.
    await reload();
    return succeeded;
  };

  const sync = async (kind: SyncAction, action: () => Promise<unknown>) => {
    setSyncing(kind);
    await run(action);
    setSyncing(null);
  };

  // Branches that were deleted on the remote stay in the list until they are
  // pruned. That needs the network, so it is not done on every refresh.
  const lastPrune = useRef(0);
  const prune = async () => {
    if (Date.now() - lastPrune.current < PRUNE_INTERVAL_MS) return;
    lastPrune.current = Date.now();
    await system.gitFetchPrune(cwd).catch((err) => console.debug("Failed to prune remote branches:", err));
  };
  const latestPrune = useRef(prune);
  useEffect(() => {
    latestPrune.current = prune;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void latestPrune.current();
    }, PRUNE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  return {
    syncing,
    prune,

    pull: (branch: string) => sync("pull", () => system.gitPull(cwd, "origin", branch)),
    push: (branch: string) => sync("push", () => system.gitPush(cwd, "origin", branch)),
    fetch: () => sync("fetch", () => system.gitFetchPrune(cwd)),

    stage: (paths: string[]) => run(() => system.gitAdd(cwd, paths), refreshStatus),
    unstage: (paths: string[]) => run(() => system.gitReset(cwd, paths), refreshStatus),
    /** Throws away the unstaged changes of tracked files and deletes untracked ones. */
    discard: (tracked: string[], untracked: string[]) =>
      run(async () => {
        if (tracked.length > 0) await system.gitRestore(cwd, tracked);
        if (untracked.length > 0) await system.gitClean(cwd, untracked);
      }, refreshStatus),
    commit: (message: string) => run(() => system.gitCommit(cwd, message)),

    checkout: (branch: string) => run(() => system.gitCheckout(cwd, branch)),
    merge: (branch: string) => run(() => system.gitMerge(cwd, branch)),
    rebase: (onto: string) => run(() => system.gitRebase(cwd, onto)),
    /** Rebases another branch onto the current one, which stays checked out. */
    rebaseOnto: (branch: string, current: string) =>
      run(async () => {
        await system.gitCheckout(cwd, branch);
        await system.gitRebase(cwd, current);
        await system.gitCheckout(cwd, current);
      }),
    createBranch: (name: string, from: string) => run(() => system.gitBranchCreate(cwd, name, from)),
    renameBranch: (name: string, newName: string) => run(() => system.gitBranchRename(cwd, name, newName)),
    renameRemoteBranch: (name: string, newName: string) =>
      run(() => system.gitRemoteBranchRename(cwd, name, newName)),
    deleteBranch: (name: string) => run(() => system.gitBranchDelete(cwd, name, true)),
  };
}

export type GitActions = ReturnType<typeof useGitActions>;
