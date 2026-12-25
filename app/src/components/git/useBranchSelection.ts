import { useEffect, useMemo, useState } from "react";
import { state, type GitBranchInfo } from "../../lib/ipc";
import { selectedBranches } from "./branchSelection";

/** Which branches the graph shows. The choice is remembered per repository. */
export function useBranchSelection(cwd: string, branches: GitBranchInfo[]) {
  const [chosen, setChosen] = useState<string[] | null>(null);

  useEffect(() => {
    let isActive = true;
    state
      .get()
      .then(({ checked_branches }) => {
        const saved = checked_branches[cwd];
        if (isActive && saved?.length) setChosen((current) => current ?? saved);
      })
      .catch((err) => console.warn("Failed to load the branch selection:", err));
    return () => {
      isActive = false;
    };
  }, [cwd]);

  const selected = useMemo(() => selectedBranches(branches, chosen), [branches, chosen]);

  const toggle = (name: string) => {
    const next = selected.includes(name) ? selected.filter((other) => other !== name) : [...selected, name];
    setChosen(next);
    state
      .updateCheckedBranches(cwd, next)
      .catch((err) => console.warn("Failed to save the branch selection:", err));
  };

  return { selected, toggle };
}
