import { describe, expect, it } from "vitest";
import { toFileEdits, toLocations } from "./protocol";

const range = { start: { line: 1, character: 0 }, end: { line: 1, character: 4 } };
const uri = "file:///a.ts";

describe("toLocations", () => {
  it("accepts all forms that servers answer with", () => {
    const location = { uri, range };
    const whole = { start: range.start, end: { line: 9, character: 0 } };
    const link = { targetUri: uri, targetRange: whole, targetSelectionRange: range };
    expect(toLocations(null)).toEqual([]);
    expect(toLocations(location)).toEqual([location]);
    expect(toLocations([location, link])).toEqual([location, location]);
  });
});

describe("toFileEdits", () => {
  const edits = [{ range, newText: "x" }];

  it("reads both forms, but not twice when a server sends both", () => {
    expect(toFileEdits({ changes: { [uri]: edits } })).toEqual([{ uri, edits }]);
    expect(toFileEdits({ changes: { [uri]: edits }, documentChanges: [{ textDocument: { uri }, edits }] })).toEqual([
      { uri, edits },
    ]);
  });

  it("leaves out operations on files", () => {
    expect(toFileEdits({ documentChanges: [{}] })).toEqual([]);
  });
});
