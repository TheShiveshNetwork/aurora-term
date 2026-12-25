import type { FileNode } from "../../../lib/ipc";
import { system } from "../../../lib/ipc";
import { isWithin } from "../../../lib/paths";

function isHidden(name: string): boolean {
  return name === ".git" || name === ".DS_Store" || /\.sw[op]$/.test(name) || name.startsWith("~");
}

/** Folders first, and names with a leading dot before the others. */
export function visibleNodes(nodes: FileNode[]): FileNode[] {
  const startsWithDot = (node: FileNode) => node.name.startsWith(".");
  return nodes
    .filter((node) => !isHidden(node.name))
    .sort(
      (a, b) =>
        Number(b.is_dir) - Number(a.is_dir) ||
        Number(startsWithDot(b)) - Number(startsWithDot(a)) ||
        a.name.localeCompare(b.name),
    );
}

export async function deleteNodes(nodes: FileNode[]): Promise<void> {
  // What is inside a deleted folder is gone with it.
  const outermost = nodes.filter(
    (node) => !nodes.some((other) => other !== node && isWithin(node.path, other.path)),
  );
  for (const node of outermost) {
    await system.deletePath(node.path);
  }
}
