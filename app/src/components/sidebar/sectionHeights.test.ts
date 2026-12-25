import { describe, expect, it } from "vitest";
import { fitHeights, moveBorder } from "./sectionHeights";

const heights = { folders: 400, "open-tabs": 100, outline: 200, timeline: 200, git: 200 };

describe("section heights", () => {
  it("fills the available height with the open sections in proportion", () => {
    const fitted = fitHeights(heights, ["folders", "open-tabs"], 1000);
    expect(fitted.folders).toBe(800);
    expect(fitted["open-tabs"]).toBe(200);
    expect(fitted.git).toBe(200);
  });

  it("never moves a border past the minimum of either section", () => {
    expect(moveBorder(heights, "folders", "git", 50)).toMatchObject({ folders: 450, git: 150 });
    expect(moveBorder(heights, "folders", "git", 999)).toMatchObject({ folders: 540, git: 60 });
    expect(moveBorder(heights, "folders", "git", -999)).toMatchObject({ folders: 60, git: 540 });
  });
});
