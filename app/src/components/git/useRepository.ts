import { useCallback, useEffect, useState } from "react";
import { system, type GitBranchInfo, type GitStatusEntry } from "../../lib/ipc";
import { errorMessage } from "../../lib/errors";
import { useGitChanges } from "../../hooks/useGitChanges";

/** Status and branches of a repository, kept up to date while it changes. */
export function useRepository(cwd: string) {
  const [status, setStatus] = useState<GitStatusEntry[] | null>(null);
  const [branches, setBranches] = useState<GitBranchInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await system.gitStatus(cwd));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [cwd]);

  const refreshBranches = useCallback(async () => {
    try {
      setBranches(await system.gitBranchList(cwd));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [cwd]);

  const refresh = useCallback(async () => {
    await Promise.all([refreshStatus(), refreshBranches()]);
  }, [refreshStatus, refreshBranches]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useGitChanges(cwd, (type) => void (type === "index" ? refreshStatus() : refresh()));

  return { status, branches, error, refresh, refreshStatus };
}
