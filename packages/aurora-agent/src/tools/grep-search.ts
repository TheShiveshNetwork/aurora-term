import * as path from 'node:path';
import { RE2JS } from 're2js';
import { z } from 'zod';
import { defineTool } from './define-tool';
import { readTextFile, resolveDirectory, walkFiles } from './files';
import { compileGlob } from './glob-pattern';

const MAX_MATCHES = 100;
const MAX_LINE_CHARS = 500;

interface Match {
  file: string;
  line: number;
  text: string;
}

async function findMatches(root: string, pattern: RE2JS, include: RE2JS | null) {
  const matches: Match[] = [];
  for await (const file of walkFiles(root)) {
    if (include && !include.test(path.posix.basename(file)) && !include.test(file)) continue;
    const content = await readTextFile(path.join(root, file)).catch(() => '');
    if (content.includes('\0')) continue;
    const lines = content.split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (!pattern.test(line)) continue;
      if (matches.length === MAX_MATCHES) return { matches, truncated: true };
      matches.push({ file, line: index + 1, text: line.trim().slice(0, MAX_LINE_CHARS) });
    }
  }
  return { matches, truncated: false };
}

function format(matches: Match[], truncated: boolean): string {
  if (matches.length === 0) return 'No matches found';
  const lines = [`Found ${matches.length} matches${truncated ? ' (more matches available)' : ''}`];
  let currentFile = '';
  for (const { file, line, text } of matches) {
    if (file !== currentFile) lines.push('', `${file}:`);
    currentFile = file;
    lines.push(`  Line ${line}: ${text}`);
  }
  if (truncated) lines.push('', '(Results truncated. Use a more specific path or pattern.)');
  return lines.join('\n');
}

export const grepSearchTool = defineTool({
  id: 'grep_search',
  description: `Search file contents recursively with a regular expression.
- Letter case does not matter
- Lookarounds and backreferences are not supported
- Searches line by line, and returns file paths and line numbers with the matching lines
- Filter files with the include parameter (eg. "*.js", "*.{ts,tsx}")
- Skips dependencies, build output, version control folders, binary and very large files`,
  input: z.object({
    pattern: z.string().min(1).describe('The regex pattern to search for in file contents.'),
    path: z.string().default('.').describe('The directory to search in, relative to workspace root.'),
    include: z.string().optional().describe('File pattern to include in the search (e.g. "*.js", "*.{ts,tsx}")'),
  }),
  execute: async ({ pattern, path: directory, include }) => {
    const root = await resolveDirectory(directory);
    const { matches, truncated } = await findMatches(
      root,
      // Unlike a `RegExp`, it cannot hang on a pattern like `(a+)+$`.
      RE2JS.compile(RE2JS.translateRegExp(pattern), RE2JS.CASE_INSENSITIVE),
      include ? compileGlob(include) : null,
    );
    return { output: format(matches, truncated) };
  },
});
