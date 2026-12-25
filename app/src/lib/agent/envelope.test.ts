import { describe, expect, it } from "vitest";
import { sanitizeMessage } from "./envelope";

describe("sanitizeMessage", () => {
  it("keeps plain text", () => {
    expect(sanitizeMessage("All done")).toBe("All done");
  });

  it("shows only the message, also when it is wrapped twice", () => {
    const inner = JSON.stringify({ status: "completed", message: "Hi" });
    expect(sanitizeMessage(inner)).toBe("Hi");
    expect(sanitizeMessage(JSON.stringify({ status: "completed", message: inner }))).toBe("Hi");
  });

  it("finds the message in an answer that is cut off", () => {
    expect(sanitizeMessage('{"status":"completed","message":"First\\nsecond')).toBe("First\nsecond");
  });

  it("finds the message around quotes without a backslash", () => {
    expect(sanitizeMessage('{"message":"Use "x" here","status":"completed"}')).toBe('Use "x" here');
  });

  it("never shows raw JSON", () => {
    expect(sanitizeMessage('{"status":"executing"}')).toContain("incomplete");
    expect(sanitizeMessage('{"a":')).toContain("malformed");
  });
});
