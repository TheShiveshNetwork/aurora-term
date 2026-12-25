import type { SearchResult } from "@aurora/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/errors";
import { system } from "../lib/ipc";
import { useTauriEvent } from "./useTauriEvent";

const DELAY_MS = 400;

export interface FileSearch {
  query: string;
  include: string;
  exclude: string;
  caseSensitive: boolean;
}

interface Outcome {
  /** What was searched. */
  key: string;
  results: SearchResult[];
  error: string | null;
}

function splitPatterns(patterns: string): string[] {
  return patterns
    .split(",")
    .map((pattern) => pattern.trim())
    .filter(Boolean);
}

/** Searches in the files of a folder while the user types, and again when the files change. */
export function useFileSearch(root: string, { query, include, exclude, caseSensitive }: FileSearch) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latestRun = useRef(0);
  const text = query.trim();
  const key = JSON.stringify([root, text, include, exclude, caseSensitive]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    const run = ++latestRun.current;
    if (!root || !text) {
      setOutcome(null);
      return;
    }
    const finish = (found: Omit<Outcome, "key">) => {
      if (run === latestRun.current) setOutcome({ key, ...found });
    };
    timer.current = setTimeout(() => {
      system
        .searchInFiles(root, text, splitPatterns(include), splitPatterns(exclude), caseSensitive)
        .then((results) => finish({ results, error: null }))
        .catch((error) => finish({ results: [], error: errorMessage(error) }));
    }, DELAY_MS);
  }, [root, text, include, exclude, caseSensitive, key]);

  useEffect(() => {
    schedule();
    return () => {
      clearTimeout(timer.current);
      latestRun.current++;
    };
  }, [schedule]);

  useTauriEvent("fs-tree-changed", schedule);

  return { outcome, isSearching: text !== "" && outcome?.key !== key };
}
