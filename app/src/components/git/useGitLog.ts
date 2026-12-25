import { useCallback, useEffect, useRef, useState } from "react";
import { useGitChanges } from "../../hooks/useGitChanges";
import { errorMessage } from "../../lib/errors";
import { system, type GitLogResult } from "../../lib/ipc";

const PAGE_SIZE = 100;

/** The history of a repository. Without `branchNames` it is that of all branches. */
export function useGitLog(cwd: string, branchNames: string[] = []) {
  const [log, setLog] = useState<GitLogResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // A new array with the same names is no reason to load everything again.
  const branchKey = JSON.stringify(branchNames);
  const latestRequest = useRef(0);

  const loadPage = useCallback(
    (skip: number) => system.getGitLog(cwd, PAGE_SIZE, skip, JSON.parse(branchKey)),
    [cwd, branchKey],
  );

  const reload = useCallback(async () => {
    if (!cwd) return;
    const request = ++latestRequest.current;
    try {
      const firstPage = await loadPage(0);
      if (request !== latestRequest.current) return;
      setLog(firstPage);
      setError(null);
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err));
    } finally {
      if (request === latestRequest.current) setIsLoadingMore(false);
    }
  }, [cwd, loadPage]);

  useEffect(() => {
    void reload();
    return () => {
      latestRequest.current++;
    };
  }, [reload]);

  useGitChanges(cwd, (type) => {
    if (type !== "index") void reload();
  });

  const loadMore = useCallback(async () => {
    if (!log?.has_more || isLoadingMore) return;
    const request = latestRequest.current;
    setIsLoadingMore(true);
    try {
      const { commits, has_more } = await loadPage(log.commits.length);
      if (request === latestRequest.current) setLog({ ...log, commits: [...log.commits, ...commits], has_more });
    } catch (err) {
      console.warn("Failed to load more commits:", err);
      // Otherwise it would try again at once, and for ever.
      if (request === latestRequest.current) setLog({ ...log, has_more: false });
    } finally {
      if (request === latestRequest.current) setIsLoadingMore(false);
    }
  }, [log, isLoadingMore, loadPage]);

  return { log, error, isLoadingMore, reload, loadMore };
}
