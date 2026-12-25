import { useEffect, useState } from "react";
import { system } from "../lib/ipc";

/** The root of the repository that contains a folder, or null when there is none. */
export function useGitRoot(directory: string): string | null {
  const [root, setRoot] = useState<string | null>(null);

  useEffect(() => {
    setRoot(null);
    if (!directory) return;
    let cancelled = false;
    system
      .gitRoot(directory)
      .then((found) => {
        if (!cancelled) setRoot(found);
      })
      .catch((error) => console.warn("Failed to look for a repository:", error));
    return () => {
      cancelled = true;
    };
  }, [directory]);

  return root;
}
