import { useCallback, useEffect, useRef, useState } from "react";
import { system, type GitBranchInfo, type GitStatusEntry } from "../../lib/ipc";
import { errorMessage } from "../../lib/errors";
import { notifyError } from "../../lib/notify";
import { useGitChanges } from "../../hooks/useGitChanges";

/** Status and branches of a repository, kept up to date while it changes. */
export function useRepository(cwd: string) {
  const [status, setStatus] = useState<GitStatusEntry[] | null>(null);
  const [branches, setBranches] = useState<GitBranchInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Answers can arrive in another order than their requests.
  const latest = useRef({ status: 0, branches: 0 });

  const refreshStatus = useCallback(async () => {
    const request = ++latest.current.status;
    try {
      const entries = await system.gitStatus(cwd);
      if (request !== latest.current.status) return;
      setStatus(entries);
      setError(null);
    } catch (err) {
      if (request === latest.current.status) setError(errorMessage(err));
    }
  }, [cwd]);

  const refreshBranches = useCallback(async () => {
    const request = ++latest.current.branches;
    try {
      const list = await system.gitBranchList(cwd);
      if (request === latest.current.branches) setBranches(list);
    } catch (err) {
      if (request !== latest.current.branches) return;
      setBranches((current) => current ?? []);
      notifyError(err);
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
