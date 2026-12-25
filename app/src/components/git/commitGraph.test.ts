import { describe, expect, it } from "vitest";
import type { GitLogResult } from "../../lib/ipc";
import { buildCommitGraph, FILE_ROW_HEIGHT, layOutCommits, ROW_HEIGHT } from "./commitGraph";

const commit = (hash: string, ...parents: string[]) => ({ hash, parents, author: "", date: "", message: hash });

// main: a - b - e, feature: b - c - d
const log: GitLogResult = {
  commits: [commit("e", "b"), commit("d", "c"), commit("c", "b"), commit("b", "a"), commit("a")],
  branches: [
    { name: "main", commit_hash: "e" },
    { name: "feature", commit_hash: "d" },
  ],
  tags: [],
  current_branch: "main",
  has_more: false,
};

describe("commitGraph", () => {
  it("keeps the current branch in the first lane and a branch in one lane", () => {
    const { nodes, laneCount } = buildCommitGraph(log, log.branches);
    expect(["e", "b", "a"].map((hash) => nodes.get(hash)?.lane)).toEqual([0, 0, 0]);
    expect(nodes.get("d")?.lane).toBe(1);
    expect(nodes.get("c")).toMatchObject({ lane: 1, color: nodes.get("d")?.color });
    expect(laneCount).toBe(2);
  });

  it("marks the commits that main does not have", () => {
    const { nodes } = buildCommitGraph({ ...log, current_branch: "feature" }, log.branches);
    expect(nodes.get("d")?.lane).toBe(0);
    expect(nodes.get("d")?.color).not.toBe(nodes.get("b")?.color);
  });

  it("makes room for the files of the expanded commit", () => {
    const files = [
      { status: "M", file_path: "x" },
      { status: "A", file_path: "y" },
    ];
    const { bounds, height } = layOutCommits(log.commits, "e", files);
    expect(bounds.get("d")?.top).toBe(ROW_HEIGHT + 2 * FILE_ROW_HEIGHT);
    expect(height).toBe(5 * ROW_HEIGHT + 2 * FILE_ROW_HEIGHT);
  });
});
