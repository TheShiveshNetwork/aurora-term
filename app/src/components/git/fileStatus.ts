import type { GitStatusEntry } from "../../lib/ipc";

const NEUTRAL = "rgba(232,234,240,0.35)";

const COLORS: Record<string, string> = {
  M: "rgba(255,179,0,0.75)",
  A: "rgba(80,227,194,0.75)",
  D: "rgba(255,107,107,0.75)",
  R: "rgba(79,140,255,0.75)",
  C: "rgba(80,227,194,0.75)",
  U: "rgba(239,83,80,0.8)",
};

const CONFLICTS = ["DD", "AU", "UD", "UA", "DU", "AA", "UU"];

export function colorOfStatus(letter: string): string {
  return COLORS[letter] ?? NEUTRAL;
}

/** One letter for a file: an untracked file counts as added. */
export function statusLetter({ x, y }: GitStatusEntry): string {
  if (x === "?") return "A";
  return x === " " ? y : x;
}

export function isUntracked({ x }: GitStatusEntry): boolean {
  return x === "?";
}

export function isStaged({ x }: GitStatusEntry): boolean {
  return !" ?!".includes(x);
}

export function hasUnstagedChanges({ y }: GitStatusEntry): boolean {
  return !" !".includes(y);
}

export function isConflicted({ x, y }: GitStatusEntry): boolean {
  return CONFLICTS.includes(x + y);
}
