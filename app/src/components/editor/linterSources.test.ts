import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import type { Extension } from "@codemirror/state";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { findProblems } from "./linterSources";

function messages(extension: string, language: Extension, doc: string): string[] {
  return findProblems(EditorState.create({ doc, extensions: [language] }), extension).map(({ message }) => message);
}

describe("findProblems", () => {
  it("checks JavaScript", () => {
    const code = "var a = 1;\ndebugger;\nconsole.log(a);\ntry { a() } catch (e) { }\n// TODO later";
    expect(messages("js", javascript(), code)).toEqual([
      "var is discouraged; use let or const instead",
      "Use of debugger statement",
      "Console logging statement",
      "Empty catch block (errors are swallowed)",
      "TODO comment found",
    ]);
  });

  it("checks Python, without mistaking similar names", () => {
    const code = "try:\n    eval(x)\nexcept:\n    printer(1)\n";
    expect(messages("py", python(), code)).toEqual([
      "Bare except clause (swallows all exceptions)",
      "Avoid eval()/exec() for security reasons",
    ]);
  });

  it("reports a placeholder in Rust once, and not for each block around it", () => {
    expect(messages("rs", rust(), "mod a { fn b() { todo!() } }")).toEqual([
      "Contains todo! or unimplemented! placeholder",
    ]);
  });

  it("checks HTML", () => {
    const code = '<p id="a" data-id="b"></p><p id="a" data-id="b"></p><img src="x"><img alt="" src="x">';
    expect(messages("html", html(), code)).toEqual([
      'Duplicate ID attribute "a"',
      'Duplicate ID attribute "a"',
      "Missing alt attribute on <img> (accessibility)",
    ]);
  });

  it("checks CSS", () => {
    expect(messages("css", css(), "a { }\nb { color: red !important }")).toEqual([
      "Empty ruleset",
      "Avoid using !important",
    ]);
  });
});
