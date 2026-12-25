import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOutputWriter, splitUnfinishedPrompt } from "./output";

describe("splitUnfinishedPrompt", () => {
  it("keeps complete output together", () => {
    expect(splitUnfinishedPrompt("hello\r\n__AURORA_CWD__=/a;EXIT_CODE=0\r\n$ ")).toEqual([
      "hello\r\n__AURORA_CWD__=/a;EXIT_CODE=0\r\n$ ",
      "",
    ]);
  });

  it("splits before a prompt line without an end", () => {
    expect(splitUnfinishedPrompt("hello\r\n__AURORA_CWD__=/a")).toEqual(["hello\r\n", "__AURORA_CWD__=/a"]);
  });

  it("splits inside of the marker", () => {
    expect(splitUnfinishedPrompt("hello\r\n__AUR")).toEqual(["hello\r\n", "__AUR"]);
  });

  it("does not hold back an underscore that the user types", () => {
    expect(splitUnfinishedPrompt("$ my_")).toEqual(["$ my_", ""]);
  });
});

describe("createOutputWriter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 16));
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup(isRaw = false) {
    const written: string[] = [];
    const writer = createOutputWriter({ write: (data) => written.push(data), isRaw: () => isRaw });
    return { writer, written };
  }

  it("removes a marker that arrives in two parts", () => {
    const { writer, written } = setup();
    writer.push("done\r\n__AURORA_");
    vi.advanceTimersByTime(20);
    writer.push("CWD__=/a;EXIT_CODE=0\r\n$ ");
    vi.advanceTimersByTime(20);
    expect(written.join("")).not.toContain("AURORA");
    expect(written.join("")).toMatch(/^done\r\n[\s\S]*\$ $/);
  });

  it("writes text that only looked like a marker after a moment", () => {
    const { writer, written } = setup();
    writer.push("__A");
    vi.advanceTimersByTime(20);
    expect(written).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(written).toEqual(["__A"]);
  });

  it("does not change the output of full-screen programs", () => {
    const { writer, written } = setup(true);
    writer.push("__AURORA_CWD__=/a");
    vi.advanceTimersByTime(20);
    expect(written).toEqual(["__AURORA_CWD__=/a"]);
  });

  it("writes nothing after it is disposed", () => {
    const { writer, written } = setup();
    writer.push("late");
    writer.dispose();
    vi.advanceTimersByTime(500);
    expect(written).toEqual([]);
  });
});
