import * as path from 'node:path';
import { z } from 'zod';
import { defineTool } from './define-tool';
import { resolveDirectory, takeFirst, walkFiles } from './files';

const MAX_FILES = 500;

async function* named(root: string, query: string) {
  for await (const file of walkFiles(root)) {
    if (path.posix.basename(file).toLowerCase().includes(query)) yield file;
  }
}

export const searchFilesTool = defineTool({
  id: 'search_files',
  description: 'Search for files whose name contains a query in the workspace directory tree.',
  input: z.object({
    query: z.string().min(1).describe('File name or a part of it (e.g. "package.json").'),
    path: z.string().default('.').describe('The directory to search in, relative to workspace root.'),
  }),
  execute: async ({ query, path: directory }) =>
    takeFirst(named(await resolveDirectory(directory), query.toLowerCase()), MAX_FILES),
});
