import { expect, it } from "vitest";
import { countConflicts, splitConflicts } from "./mergeConflicts";

const text = [
  "title",
  "=======",
  "<<<<<<< HEAD",
  "mine",
  "||||||| base",
  "old",
  "=======",
  "yours",
  ">>>>>>> branch",
  "end",
].join("\n");

it("returns both sides without the base and the markers", () => {
  expect(splitConflicts(text)).toEqual({
    ours: "title\n=======\nmine\nend",
    theirs: "title\n=======\nyours\nend",
  });
});

it("counts the conflicts", () => {
  expect(countConflicts(text)).toBe(1);
  expect(countConflicts("a <<<<<<< b")).toBe(0);
});
