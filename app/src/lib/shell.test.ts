import { describe, expect, it } from "vitest";
import { changeDirectoryCommand } from "./shell";

describe("changeDirectoryCommand", () => {
  it("does not let PowerShell run a part of the path", () => {
    expect(changeDirectoryCommand("C:\\$(calc)\\it's", true)).toBe(
      "Set-Location -LiteralPath 'C:\\$(calc)\\it''s'",
    );
    expect(changeDirectoryCommand("C:\\a\u2019;calc", true)).toBe(
      "Set-Location -LiteralPath 'C:\\a\u2019\u2019;calc'",
    );
  });

  it("does not let bash run a part of the path", () => {
    expect(changeDirectoryCommand("/tmp/$(id)/it's", false)).toBe("cd -- '/tmp/$(id)/it'\\''s'");
  });
});
