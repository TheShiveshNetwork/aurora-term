import { describe, expect, it } from "vitest";
import { createPromptReader } from "./prompt";

describe("createPromptReader", () => {
  it("reads the folder and the exit code", () => {
    expect(createPromptReader()("out\r\n__AURORA_CWD__=C:\\a;b;EXIT_CODE=3\r\n> ")).toEqual({ cwd: "C:\\a;b", exitCode: 3 });
  });

  it("reads a line that comes in pieces, once", () => {
    const read = createPromptReader();
    const pieces = ["out __AUR", "ORA_CWD__=/home", "/me;EXIT_CODE=1", "27\r\n", "$ "];
    expect(pieces.map(read)).toEqual([null, null, null, { cwd: "/home/me", exitCode: 127 }, null]);
  });

  it("returns the newest of several prompts", () => {
    const read = createPromptReader();
    expect(read("__AURORA_CWD__=/a;EXIT_CODE=1\n__AURORA_CWD__=/b;EXIT_CODE=0\n")).toEqual({ cwd: "/b", exitCode: 0 });
  });

  it("ignores the echo of the prompt command", () => {
    expect(createPromptReader()('echo "__AURORA_CWD__=$PWD;EXIT_CODE=$?"\r\n')).toBeNull();
  });
});
