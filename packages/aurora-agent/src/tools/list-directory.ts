import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { defineTool } from './define-tool';
import { resolveDirectory } from './files';

export const listDirectoryTool = defineTool({
  id: 'list_directory',
  description:
    'List the files and subdirectories of a given directory in the workspace with details on entry sizes.',
  input: z.object({
    path: z.string().default('.').describe('Directory path, relative to workspace root.'),
  }),
  execute: async ({ path: directory }) => {
    const fullPath = await resolveDirectory(directory);
    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    const files = entries.map(async (entry) => {
      const stats = entry.isFile() ? await fs.stat(path.join(fullPath, entry.name)).catch(() => null) : null;
      return { name: entry.name, isDir: entry.isDirectory(), ...(stats && { size: stats.size }) };
    });
    return { files: await Promise.all(files) };
  },
});
