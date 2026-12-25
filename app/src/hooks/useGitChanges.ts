import { useEffect, useRef } from "react";
import { system } from "../lib/ipc";
import { useTauriEvent } from "./useTauriEvent";

type GitChangeType = "index" | "refs" | "remote";

/** One git command touches several files, and each of them is reported. */
const SETTLE_MS = 300;

/** Rust has one watcher per window and repository, but several views can need it. */
const watching = new Map<string, number>();

function watch(cwd: string): () => void {
  const users = watching.get(cwd) ?? 0;
  watching.set(cwd, users + 1);
  if (users === 0) {
    system.watchGit(cwd).catch((err) => console.warn(`Failed to watch ${cwd}:`, err));
  }
  return () => {
    const remaining = (watching.get(cwd) ?? 1) - 1;
    if (remaining > 0) {
      watching.set(cwd, remaining);
      return;
    }
    watching.delete(cwd);
    system.unwatchGit(cwd).catch((err) => console.warn(`Failed to stop watching ${cwd}:`, err));
  };
}

/** Calls `onChange` when the repository at `cwd` changed, once per burst of changes. */
export function useGitChanges(cwd: string, onChange: (type: GitChangeType) => void) {
  const latestHandler = useRef(onChange);
  useEffect(() => {
    latestHandler.current = onChange;
  });

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<GitChangeType>("index");
  useEffect(() => {
    if (!cwd) return;
    const stopWatching = watch(cwd);
    return () => {
      stopWatching();
      clearTimeout(timer.current);
      pending.current = "index";
    };
  }, [cwd]);

  useTauriEvent<{ cwd: string; type: GitChangeType }>("git-changed", (change) => {
    if (change.cwd !== cwd) return;
    // Whoever reloads for changed refs also reloads what the index affects.
    if (change.type !== "index") pending.current = change.type;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const type = pending.current;
      pending.current = "index";
      latestHandler.current(type);
    }, SETTLE_MS);
  });
}
