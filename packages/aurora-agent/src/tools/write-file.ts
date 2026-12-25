import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { resolvePath } from '../project/workspace';
import { defineTool } from './define-tool';

export const writeFileTool = defineTool({
  id: 'write_file',
  description: 'Write new content to a file in the workspace. Overwrites existing files or creates new ones.',
  input: z.object({
    path: z.string().min(1).describe('Target file path, relative to workspace root.'),
    content: z.string().describe('The complete file content to write.'),
  }),
  needsApproval: true,
  execute: async ({ path: filePath, content }) => {
    const fullPath = resolvePath(filePath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content, 'utf8');
    return {};
  },
});
