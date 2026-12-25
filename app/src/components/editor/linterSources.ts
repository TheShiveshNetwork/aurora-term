import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { Diagnostic, LintSource } from "@codemirror/lint";
import type { EditorState } from "@codemirror/state";

/** Languages with a parser that marks syntax errors. */
const PARSED_EXTENSIONS = new Set([
  "js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts",
  "py", "json", "rs",
  "html", "htm",
  "css", "scss", "sass", "less",
  "xml", "svg", "plist",
  "md", "mdx", "sql", "yaml", "yml",
]);
const MAX_SHOWN_TEXT = 40;

interface Rule {
  /** The kind of syntax node that it applies to. */
  node: string;
  pattern: RegExp;
  severity: Diagnostic["severity"];
  message: string;
}

const SCRIPT_RULES: Rule[] = [
  {
    node: "VariableDeclaration",
    pattern: /^var\s/,
    severity: "warning",
    message: "var is discouraged; use let or const instead",
  },
  { node: "DebuggerStatement", pattern: /^/, severity: "warning", message: "Use of debugger statement" },
  {
    node: "CallExpression",
    pattern: /^console\.(?:log|error|warn)\(/,
    severity: "info",
    message: "Console logging statement",
  },
  {
    node: "CatchClause",
    pattern: /\{\s*\}$/,
    severity: "warning",
    message: "Empty catch block (errors are swallowed)",
  },
];

const PYTHON_RULES: Rule[] = [
  { node: "CallExpression", pattern: /^print\(/, severity: "info", message: "Print statement found" },
  {
    node: "TryStatement",
    pattern: /\bexcept\s*:/,
    severity: "warning",
    message: "Bare except clause (swallows all exceptions)",
  },
  {
    node: "CallExpression",
    pattern: /^(?:eval|exec)\(/,
    severity: "warning",
    message: "Avoid eval()/exec() for security reasons",
  },
];

const HTML_RULES: Rule[] = [
  {
    node: "SelfClosingTag",
    pattern: /^<img\b(?![^>]*\balt\b)/i,
    severity: "warning",
    message: "Missing alt attribute on <img> (accessibility)",
  },
];

const CSS_RULES: Rule[] = [
  { node: "RuleSet", pattern: /\{\s*\}$/, severity: "warning", message: "Empty ruleset" },
  { node: "Important", pattern: /^/, severity: "info", message: "Avoid using !important" },
];

const RUST_RULES: Rule[] = [
  {
    node: "MacroInvocation",
    pattern: /^(?:todo|unimplemented)!/,
    severity: "warning",
    message: "Contains todo! or unimplemented! placeholder",
  },
];

const RULES: Record<string, Rule[]> = {
  js: SCRIPT_RULES,
  jsx: SCRIPT_RULES,
  mjs: SCRIPT_RULES,
  cjs: SCRIPT_RULES,
  ts: SCRIPT_RULES,
  tsx: SCRIPT_RULES,
  mts: SCRIPT_RULES,
  cts: SCRIPT_RULES,
  py: PYTHON_RULES,
  html: HTML_RULES,
  htm: HTML_RULES,
  css: CSS_RULES,
  scss: CSS_RULES,
  rs: RUST_RULES,
};

function findDuplicateIds(text: string): Diagnostic[] {
  const attributes = [...text.matchAll(/(?<=\s)id\s*=\s*"([^"]+)"/g)];
  const counts = new Map<string, number>();
  for (const [, id = ""] of attributes) counts.set(id, (counts.get(id) ?? 0) + 1);
  return attributes
    .filter(([, id = ""]) => (counts.get(id) ?? 0) > 1)
    .map((match) => ({
      from: match.index,
      to: match.index + match[0].length,
      severity: "warning",
      message: `Duplicate ID attribute "${match[1]}"`,
    }));
}

const MAX_PARSE_MS = 200;

/** Problems that the syntax alone shows, for files without a language server. */
export function findProblems(state: EditorState, extension: string): Diagnostic[] {
  const isHtml = extension === "html" || extension === "htm";
  const problems = isHtml ? findDuplicateIds(state.doc.toString()) : [];
  const rules = RULES[extension] ?? [];

  // The editor itself only parses until a bit after what is visible.
  const tree = ensureSyntaxTree(state, state.doc.length, MAX_PARSE_MS) ?? syntaxTree(state);
  tree.iterate({
    enter: ({ name, type, from, to }) => {
      if (type.isError) {
        // An empty one is only an unfinished token at the cursor.
        if (to > from) {
          const text = state.sliceDoc(from, Math.min(to, from + MAX_SHOWN_TEXT));
          problems.push({ from, to, severity: "error", message: `Unexpected token: ${text}` });
        }
        return;
      }
      for (const { node, pattern, severity, message } of rules) {
        if (node === name && pattern.test(state.sliceDoc(from, to))) problems.push({ from, to, severity, message });
      }
      if (name.toLowerCase().includes("comment")) {
        const [marker] = /\b(?:TODO|FIXME)\b/.exec(state.sliceDoc(from, to)) ?? [];
        if (marker) problems.push({ from, to, severity: "info", message: `${marker} comment found` });
      }
    },
  });
  return problems;
}

export async function getLinterSource(extension: string): Promise<LintSource | null> {
  if (extension === "json") {
    const { jsonParseLinter } = await import("@codemirror/lang-json");
    return jsonParseLinter();
  }
  if (!PARSED_EXTENSIONS.has(extension)) return null;
  return (view) => findProblems(view.state, extension);
}
