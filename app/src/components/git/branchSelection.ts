import type { GitBranchInfo } from "../../lib/ipc";

const MAIN_BRANCHES = ["main", "master", "origin/main", "origin/master"];

export function findMainBranch(branches: GitBranchInfo[]): string | undefined {
  return MAIN_BRANCHES.find((name) => branches.some((branch) => branch.name === name));
}

/**
 * The branches to show in the graph: the ones that the user chose and that
 * still exist, or else the main one. The current branch is always there.
 */
export function selectedBranches(branches: GitBranchInfo[], chosen: string[] | null): string[] {
  const main = findMainBranch(branches);
  const wanted = new Set(chosen ?? (main ? [main] : []));
  return branches.filter(({ name, current }) => current || wanted.has(name)).map(({ name }) => name);
}
