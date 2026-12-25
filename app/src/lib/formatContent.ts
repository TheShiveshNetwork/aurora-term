const MARKUP = /\.(?:html?|xml|svg)$/i;
/** Elements that never have a closing tag. */
const VOID_ELEMENT = /^<(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i;

/** Formats a file that has no language server. Throws when it is not valid JSON. */
export function formatContent(text: string, filePath: string): string {
  if (/\.json$/i.test(filePath)) return JSON.stringify(JSON.parse(text), null, 2);
  const lines = text.split("\n");
  if (MARKUP.test(filePath)) return indentMarkup(lines);
  return lines.map((line) => line.trimEnd()).join("\n");
}

function indentMarkup(lines: string[]): string {
  let depth = 0;
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith("</")) depth = Math.max(0, depth - 1);
      const indented = "  ".repeat(depth) + line;
      const opens = /^<[a-z]/i.test(line) && !line.includes("</") && !line.endsWith("/>") && !VOID_ELEMENT.test(line);
      if (opens) depth++;
      return indented;
    })
    .join("\n");
}
