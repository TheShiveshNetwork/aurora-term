import { expect, it } from "vitest";
import { formatContent } from "./formatContent";

it("formats JSON, and refuses to touch it when it is broken", () => {
  expect(formatContent('{"a":1}', "a.json")).toBe('{\n  "a": 1\n}');
  expect(() => formatContent("{", "a.json")).toThrow();
});

it("indents markup by its nesting", () => {
  const source = ["<!doctype html>", "<div>", '<img src="a">', "<br/>", "<p>x</p>", "</div>", "<hr>"].join("\n");
  expect(formatContent(source, "a.html")).toBe(
    ["<!doctype html>", "<div>", '  <img src="a">', "  <br/>", "  <p>x</p>", "</div>", "<hr>"].join("\n"),
  );
});

it("only removes the spaces at the end of other files", () => {
  expect(formatContent("  a  \nb\t", "a.txt")).toBe("  a\nb");
});
