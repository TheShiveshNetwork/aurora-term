import { beforeEach, describe, expect, it, vi } from "vitest";

const readFileContent = vi.hoisted(() => vi.fn<(path: string) => Promise<string>>());
const writeFileContent = vi.hoisted(() => vi.fn<(path: string, content: string) => Promise<void>>());
vi.mock("./ipc", () => ({ system: { readFileContent, writeFileContent } }));

import { readTextFile, writeTextFile, type TextFile } from "./textFile";

const text = (content: string): TextFile => ({ content, lineEnding: "\n" });

beforeEach(() => {
  readFileContent.mockReset();
  writeFileContent.mockReset();
});

describe("readTextFile", () => {
  it.each([
    ["a\r\nb\r\n", "a\nb\n", "\r\n"],
    ["a\nb\n", "a\nb\n", "\n"],
    ["a\nb\nc\r\n", "a\nb\nc\n", "\n"],
    ["", "", "\n"],
  ])("reads the lines of %j", async (raw, content, lineEnding) => {
    readFileContent.mockResolvedValue(raw);
    expect(await readTextFile("/a")).toEqual({ content, lineEnding });
  });
});

describe("writeTextFile", () => {
  it("keeps the line endings of the file", async () => {
    writeFileContent.mockResolvedValue();
    await writeTextFile("/a", { content: "a\nb\n", lineEnding: "\r\n" });
    expect(writeFileContent).toHaveBeenCalledWith("/a", "a\r\nb\r\n");
  });

  it("writes the same file in the order of the calls", async () => {
    const written: string[] = [];
    writeFileContent.mockImplementation(async (_path, content) => {
      await new Promise((resolve) => setTimeout(resolve, content === "old" ? 20 : 0));
      written.push(content);
    });
    await Promise.all([writeTextFile("C:\\a.txt", text("old")), writeTextFile("c:/a.txt", text("new"))]);
    expect(written).toEqual(["old", "new"]);
  });

  it("goes on after a write that failed", async () => {
    writeFileContent.mockRejectedValueOnce(new Error("locked")).mockResolvedValueOnce();
    const failed = writeTextFile("/a", text("1"));
    const next = writeTextFile("/a", text("2"));
    await expect(failed).rejects.toThrow("locked");
    await expect(next).resolves.toBeUndefined();
  });
});
