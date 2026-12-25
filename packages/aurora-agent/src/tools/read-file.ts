import { z } from 'zod';
import { resolvePath } from '../project/workspace';
import { defineTool } from './define-tool';
import { readTextFile } from './files';

export const readFileTool = defineTool({
  id: 'read_file',
  description: 'Read the contents of a file in the workspace.',
  input: z.object({ path: z.string().describe('File path, relative to workspace root.') }),
  execute: async ({ path }) => ({ content: await readTextFile(resolvePath(path)) }),
});
