import type { FileNode } from "../../../lib/ipc";

type TreeRow =
  | { kind: "node"; node: FileNode; depth: number; isOpen: boolean }
  | { kind: "message"; folder: string; depth: number; text: string }
  | { kind: "new-entry"; folder: string; depth: number };

interface TreeState {
  listings: ReadonlyMap<string, FileNode[]>;
  expanded: ReadonlySet<string>;
  /** The folder that a new file or folder is being named in. */
  newEntryFolder?: string;
}

/** The lines of the file tree from top to bottom. */
export function treeRows(folder: string, state: TreeState, depth = 0): TreeRow[] {
  const nodes = state.listings.get(folder);
  const rows: TreeRow[] = [];
  for (const node of nodes ?? []) {
    const isOpen = node.is_dir && state.expanded.has(node.path);
    rows.push({ kind: "node", node, depth, isOpen });
    if (isOpen) rows.push(...treeRows(node.path, state, depth + 1));
  }
  if (state.newEntryFolder === folder) rows.push({ kind: "new-entry", folder, depth });
  else if (!nodes) rows.push({ kind: "message", folder, depth, text: "Loading…" });
  else if (nodes.length === 0) rows.push({ kind: "message", folder, depth, text: "Empty" });
  return rows;
}
