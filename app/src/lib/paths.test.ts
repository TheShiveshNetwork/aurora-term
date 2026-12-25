import { describe, expect, it } from "vitest";
import { baseName, isWithin, joinPath, parentDirectory, pathsEqual, relativePath } from "./paths";

describe("paths", () => {
  it("splits paths of both kinds", () => {
    expect(baseName("C:\\a\\b.ts")).toBe("b.ts");
    expect(baseName("/a/b/")).toBe("b");
    expect(parentDirectory("C:\\a\\b.ts")).toBe("C:\\a");
    expect(parentDirectory("C:\\a")).toBe("C:\\");
    expect(parentDirectory("/a")).toBe("/");
    expect(parentDirectory("a")).toBe("");
  });

  it("joins with the separator the directory uses", () => {
    expect(joinPath("C:\\a", "b")).toBe("C:\\a\\b");
    expect(joinPath("C:\\", "b")).toBe("C:\\b");
    expect(joinPath("/a", "b")).toBe("/a/b");
  });

  it("compares by location, and by case only where the system does", () => {
    expect(pathsEqual("file:///c:/A/b.ts", "C:\\a\\b.ts")).toBe(true);
    expect(pathsEqual("file:///home/a", "/home/a")).toBe(true);
    expect(pathsEqual("/home/A", "/home/a")).toBe(false);
  });

  it("does not take a sibling with the same prefix for a child", () => {
    expect(isWithin("/a/bc", "/a/b")).toBe(false);
    expect(isWithin("/a/b/c", "/a/b")).toBe(true);
    expect(isWithin("/a", "/")).toBe(true);
    expect(relativePath("C:\\a\\b\\c.ts", "c:\\A")).toBe("b\\c.ts");
    expect(relativePath("/ab/c.ts", "/a")).toBe("/ab/c.ts");
  });
});
