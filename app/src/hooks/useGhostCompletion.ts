import { useEffect, useState } from "react";
import { system } from "../lib/ipc";
import { completeFromHistory, completeName, pathToComplete, resolveDirectory } from "../lib/terminal/completion";

const DELAY_MS = 90;

/** Proposes how the command that the user types could go on: with a file, or like an earlier one. */
export function useGhostCompletion(input: string, history: string[], cwd: string, isEnabled: boolean): string {
  const [pathCompletion, setPathCompletion] = useState("");

  useEffect(() => {
    setPathCompletion("");
    const path = isEnabled && cwd ? pathToComplete(input) : null;
    if (!path) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      system
        .readDir(resolveDirectory(cwd, path.directory))
        .then((entries) => {
          if (!cancelled) setPathCompletion(completeName(path.prefix, entries));
        })
        // Most words are no path.
        .catch(() => {});
    }, DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [input, cwd, isEnabled]);

  return isEnabled ? pathCompletion || completeFromHistory(input, history) : "";
}
