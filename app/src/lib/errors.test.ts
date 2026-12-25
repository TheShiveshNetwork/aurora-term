import { describe, expect, it } from "vitest";
import { errorMessage, errorTitle } from "./errors";

describe("errors", () => {
  it("reads the errors that Rust sends", () => {
    expect(errorMessage({ Io: "file not found" })).toBe("file not found");
    expect(errorTitle({ Ai: "no key" })).toBe("AI Error");
  });

  it("reads other errors", () => {
    expect(errorMessage(new Error("broken"))).toBe("broken");
    expect(errorMessage("broken")).toBe("broken");
    expect(errorMessage({ code: 1 })).toBe('{"code":1}');
    expect(errorTitle(new Error("broken"))).toBeUndefined();
  });
});
