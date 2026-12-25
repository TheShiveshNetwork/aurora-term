import { describe, expect, it } from "vitest";
import { layoutDiff } from "./diffLayout";

const diff = [
  "--- a/x",
  "+++ b/x",
  "@@ -10,6 +10,6 @@ fn",
  " a",
  " b",
  " c",
  " d",
  "-old",
  "+new",
  " e",
  "",
].join("\n");

describe("layoutDiff", () => {
  it("numbers the lines like the files do", () => {
    expect(layoutDiff(diff).map((line) => line.fileLine)).toEqual([
      undefined,
      undefined,
      undefined,
      10,
      11,
      12,
      13,
      14,
      14,
      15,
    ]);
  });

  it("replaces long unchanged parts by one line", () => {
    const lines = layoutDiff(diff, new Set());
    expect(lines[3]).toEqual({ text: "… 4 unchanged lines …", collapsed: 3 });
    expect(lines.slice(4).map((line) => line.text)).toEqual(["-old", "+new", " e"]);
  });

  it("shows the parts that were expanded", () => {
    expect(layoutDiff(diff, new Set([3]))).toEqual(layoutDiff(diff));
  });
});
