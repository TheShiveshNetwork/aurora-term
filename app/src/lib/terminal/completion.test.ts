import { describe, expect, it } from "vitest";
import { completeFromHistory, completeName, pathToComplete, resolveDirectory } from "./completion";

describe("completeFromHistory", () => {
  it("prefers the newest command and ignores the case", () => {
    expect(completeFromHistory("Git ", ["git status", "git push"])).toBe("push");
  });

  it("completes nothing for an empty or complete input", () => {
    expect(completeFromHistory("", ["ls"])).toBe("");
    expect(completeFromHistory("ls", ["ls"])).toBe("");
  });
});

describe("pathToComplete", () => {
  it("ignores the name of a command", () => {
    expect(pathToComplete("gi")).toBeNull();
    expect(pathToComplete("")).toBeNull();
  });

  it("finds paths in arguments and in place of a command", () => {
    expect(pathToComplete("cat src/ma")).toEqual({ directory: "src/", prefix: "ma" });
    expect(pathToComplete("cd ")).toEqual({ directory: "", prefix: "" });
    expect(pathToComplete(".\\scr")).toEqual({ directory: ".\\", prefix: "scr" });
  });

  it("does not guess the home folder", () => {
    expect(pathToComplete("cd ~/pro")).toBeNull();
  });
});

describe("resolveDirectory", () => {
  it("keeps absolute paths and joins the others", () => {
    expect(resolveDirectory("C:\\work", "D:/other/")).toBe("D:/other/");
    expect(resolveDirectory("C:\\work", "../lib/")).toBe("C:\\work\\..\\lib\\");
    expect(resolveDirectory("/work", "")).toBe("/work");
  });
});

describe("completeName", () => {
  const entry = (name: string, is_dir = false) => ({ name, path: name, is_dir });

  it("puts folders first and marks them", () => {
    expect(completeName("s", [entry("setup.ts"), entry("src", true)])).toBe("rc/");
  });

  it("shows hidden files only when asked for", () => {
    expect(completeName("", [entry(".env")])).toBe("");
    expect(completeName(".e", [entry(".env")])).toBe("nv");
  });
});
