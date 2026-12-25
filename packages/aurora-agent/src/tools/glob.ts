import type { RE2JS } from 're2js';
import { z } from 'zod';
import { defineTool } from './define-tool';
import { resolveDirectory, takeFirst, walkFiles } from './files';
import { compileGlob } from './glob-pattern';

const MAX_FILES = 500;

async function* matching(root: string, pattern: RE2JS) {
  for await (const file of walkFiles(root)) if (pattern.test(file)) yield file;
}

export const globTool = defineTool({
  id: 'glob',
  description:
    'Find files in the workspace matching a wildcard glob pattern (e.g. "src/**/*.ts"). Skips dependencies, build output and version control folders.',
  input: z.object({
    pattern: z.string().min(1).describe('The glob pattern to match files against.'),
    path: z.string().default('.').describe('The directory to search in, relative to workspace root.'),
  }),
  execute: async ({ pattern, path }) =>
    takeFirst(matching(await resolveDirectory(path), compileGlob(pattern)), MAX_FILES),
});
