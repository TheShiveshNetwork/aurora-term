import * as fs from 'node:fs/promises';
import { z } from 'zod';
import { resolvePath } from '../project/workspace';
import { defineTool } from './define-tool';
import { readTextFile } from './files';

/** Models write `\n`, also for a file that has `\r\n`. */
function withLineEndingsOf(content: string, text: string): string {
  const normalized = text.replaceAll('\r\n', '\n');
  return content.includes('\r\n') ? normalized.replaceAll('\n', '\r\n') : normalized;
}

/** Replaces the first place where `search` is found. Returns null when there is none. */
export function applyPatch(content: string, search: string, replace: string): string | null {
  const block = content.includes(search) ? search : withLineEndingsOf(content, search);
  if (!content.includes(block)) return null;
  // With a function, because `$&` in a string has a meaning.
  return content.replace(block, () => withLineEndingsOf(content, replace));
}

export const patchFileTool = defineTool({
  id: 'patch_file',
  description: 'Patch an existing file by replacing a specific search block with a replacement block of code.',
  input: z.object({
    path: z.string().min(1).describe('Target file path, relative to workspace root.'),
    search: z.string().min(1).describe('The exact block of code to search for. Must match exactly including whitespace.'),
    replace: z.string().describe('The replacement block of code.'),
  }),
  needsApproval: true,
  execute: async ({ path, search, replace }) => {
    const fullPath = resolvePath(path);
    const content = await readTextFile(fullPath);
    const patched = applyPatch(content, search, replace);
    if (patched === null) {
      const hint = content.includes(search.trim())
        ? 'It is there with different whitespace around it.'
        : 'Read the file again with read_file, and copy the block with its indentation and line breaks.';
      throw new Error(`Search block not found in ${fullPath}. ${hint}`);
    }
    await fs.writeFile(fullPath, patched, 'utf8');
    return {};
  },
});
