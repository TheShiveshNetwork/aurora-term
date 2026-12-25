import type { ChangedFile, GitCommit, GitLogResult, GitRef } from "../../lib/ipc";

export const ROW_HEIGHT = 20;
export const FILE_ROW_HEIGHT = 18;
export const LANE_WIDTH = 12;

const MAIN_COLOR = "#FF9800";
const REMOTE_MAIN_COLOR = "#FFD600";
const CURRENT_COLOR = "#9A7CFF";
const OTHER_COLORS = [
  "#FF6B6B",
  "#50E3C2",
  "#4F8CFF",
  "#FF7043",
  "#42C6FF",
  "#69F0AE",
  "#FF80AB",
  "#B388FF",
];

const MAIN_NAMES = ["main", "master"];
const REMOTE_MAIN_NAMES = ["origin/main", "origin/master"];

export function isMainBranch(name: string): boolean {
  return MAIN_NAMES.includes(name) || REMOTE_MAIN_NAMES.includes(name);
}

interface CommitNode {
  lane: number;
  color: string;
  /** The branches that point at this commit. */
  branches: string[];
}

export interface CommitGraph {
  currentBranch: string;
  branchColors: Map<string, string>;
  nodes: Map<string, CommitNode>;
  laneCount: number;
}

export interface CommitBounds {
  center: number;
  top: number;
  bottom: number;
}

const otherColor = (index: number) => OTHER_COLORS[index % OTHER_COLORS.length] ?? CURRENT_COLOR;

function colorBranches(branches: GitRef[], currentBranch: string): Map<string, string> {
  let others = 0;
  return new Map(
    branches.map(({ name }) => {
      if (name === currentBranch) return [name, CURRENT_COLOR];
      if (REMOTE_MAIN_NAMES.includes(name)) return [name, REMOTE_MAIN_COLOR];
      if (MAIN_NAMES.includes(name)) return [name, MAIN_COLOR];
      return [name, otherColor(others++)];
    }),
  );
}

/** The commits that can be reached from `tip`. */
function ancestors(tip: string | undefined, commits: Map<string, GitCommit>, onlyFirstParent: boolean): Set<string> {
  const found = new Set<string>();
  const pending = tip ? [tip] : [];
  for (let hash = pending.pop(); hash !== undefined; hash = pending.pop()) {
    if (found.has(hash)) continue;
    found.add(hash);
    const parents = commits.get(hash)?.parents ?? [];
    pending.push(...(onlyFirstParent ? parents.slice(0, 1) : parents));
  }
  return found;
}

/**
 * Puts the first parents of the current branch in lane 0 and each other branch in
 * a lane of its own. Commits come newest first.
 */
export function buildCommitGraph({ commits, current_branch }: GitLogResult, branches: GitRef[]): CommitGraph {
  const currentBranch = current_branch ?? "main";
  const branchColors = colorBranches(branches, currentBranch);
  const tips = new Map(branches.map(({ name, commit_hash }) => [name, commit_hash]));
  const byHash = new Map(commits.map((commit) => [commit.hash, commit]));

  const spine = ancestors(tips.get(currentBranch), byHash, true);
  const mainBranch = ["origin/main", ...MAIN_NAMES].find((name) => tips.has(name));
  const merged =
    mainBranch && mainBranch !== currentBranch ? ancestors(tips.get(mainBranch), byHash, false) : spine;

  const lanes = new Map<string, number>();
  const laneOf = (branch: string) => {
    const lane = lanes.get(branch) ?? lanes.size + 1;
    lanes.set(branch, lane);
    return lane;
  };

  const branchOfCommit = new Map<string, string>();
  const nodes = new Map<string, CommitNode>();
  for (const { hash, parents } of commits) {
    const own = branches.filter((branch) => branch.commit_hash === hash).map(({ name }) => name);
    const other = own.find((name) => name !== currentBranch);
    if (spine.has(hash)) {
      own.filter((name) => name !== currentBranch).forEach(laneOf);
      nodes.set(hash, { lane: 0, color: merged.has(hash) ? MAIN_COLOR : CURRENT_COLOR, branches: own });
      continue;
    }
    const branch = other ?? branchOfCommit.get(hash);
    const lane = branch ? laneOf(branch) : 1;
    nodes.set(hash, { lane, color: (branch && branchColors.get(branch)) ?? otherColor(lane), branches: own });
    // The first parent of a commit is on the same branch.
    const [parent] = parents;
    if (branch && parent && !branchOfCommit.has(parent)) branchOfCommit.set(parent, branch);
  }

  const laneCount = Math.max(1, ...[...nodes.values()].map(({ lane }) => lane + 1));
  return { currentBranch, branchColors, nodes, laneCount };
}

/** Where the row of each commit is. The files of the expanded one are below it. */
export function layOutCommits(commits: GitCommit[], expandedHash: string | null, files: ChangedFile[] | undefined) {
  const bounds = new Map<string, CommitBounds>();
  let y = 0;
  for (const { hash } of commits) {
    const top = y;
    y += ROW_HEIGHT;
    // Without files there is one row that says so.
    if (hash === expandedHash) y += Math.max(1, files?.length ?? 0) * FILE_ROW_HEIGHT;
    bounds.set(hash, { top, center: top + ROW_HEIGHT / 2, bottom: y });
  }
  return { bounds, height: y };
}
