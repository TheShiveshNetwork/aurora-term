import { useCallback, useEffect, useRef, useState } from "react";
import { system, type FileNode } from "../../../lib/ipc";
import { isWithin } from "../../../lib/paths";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { visibleNodes } from "./fileNodes";
import { errorMessage } from "../../../lib/errors";

const REFRESH_DELAY_MS = 300;

/** The listings of the open folders below `root`, kept up to date with the disk. */
export function useFileTree(root: string) {
  const [listings, setListings] = useState<ReadonlyMap<string, FileNode[]>>(new Map());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const latestLoads = useRef(new Map<string, number>());
  const loadCount = useRef(0);

  const load = useCallback(async (folder: string): Promise<FileNode[]> => {
    const id = ++loadCount.current;
    latestLoads.current.set(folder, id);
    const nodes = visibleNodes(await system.readDir(folder));
    // An older request can be answered last.
    if (latestLoads.current.get(folder) === id) {
      setListings((previous) =>
        JSON.stringify(previous.get(folder)) === JSON.stringify(nodes)
          ? previous
          : new Map(previous).set(folder, nodes),
      );
    }
    return nodes;
  }, []);

  const loadRoot = useCallback(async () => {
    try {
      await load(root);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [load, root]);

  const collapse = useCallback((folder: string) => {
    setExpanded((previous) => new Set([...previous].filter((path) => path !== folder)));
  }, []);

  const expand = useCallback(
    async (folder: string) => {
      setExpanded((previous) => (previous.has(folder) ? previous : new Set(previous).add(folder)));
      try {
        await load(folder);
      } catch (e) {
        console.warn(`Cannot open ${folder}:`, e);
        collapse(folder);
      }
    },
    [load, collapse],
  );

  const refresh = useCallback(async () => {
    await Promise.all([loadRoot(), ...[...expanded].map(expand)]);
  }, [loadRoot, expand, expanded]);

  /** Open the folders on the way to `path`. */
  const reveal = useCallback(
    async (path: string) => {
      let folder = root;
      for (;;) {
        const nodes = await load(folder);
        const next = nodes.find((node) => node.is_dir && node.path !== path && isWithin(path, node.path));
        if (!next) return;
        folder = next.path;
        setExpanded((previous) => new Set(previous).add(next.path));
      }
    },
    [load, root],
  );

  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  useEffect(() => {
    void loadRoot();
  }, [loadRoot]);

  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);
  useEffect(() => () => clearTimeout(refreshTimer.current), []);
  useTauriEvent<void>("fs-tree-changed", () => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => void latestRefresh.current(), REFRESH_DELAY_MS);
  });

  return {
    listings,
    expanded,
    error,
    isLoading: !error && !listings.has(root),
    expand,
    collapse,
    collapseAll,
    reveal,
    refresh,
  };
}
