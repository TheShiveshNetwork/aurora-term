import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { formatFileContexts, formatSelection, readFileContext } from '../project/file-context';
import { listMcpServers } from '../project/mcp-servers';
import { listSkills } from '../project/skills';
import { getWorkspaceRoot, setWorkspaceRoot } from '../project/workspace';

const MAX_PREVIEW_CHARS = 20_000;

const fileContextSchema = z.object({
  paths: z.array(z.string()),
  cwd: z.string().nullish(),
  preview_chars: z.number().int().positive().max(MAX_PREVIEW_CHARS).nullish(),
  selection: z
    .object({ path: z.string(), startLine: z.number(), endLine: z.number(), text: z.string() })
    .nullish(),
});
const folderSchema = z.object({ cwd: z.string().optional() });

function countAll({ project, global }: { project: unknown[]; global: unknown[] }): number {
  return project.length + global.length;
}

/** What the agent knows about the open project. */
export function registerProjectRoutes(server: FastifyInstance) {
  server.post('/api/file/context', async (request) => {
    const { paths, cwd, preview_chars, selection } = fileContextSchema.parse(request.body);
    const root = cwd?.trim() || getWorkspaceRoot();
    const files = await Promise.all(paths.map((path) => readFileContext(path, root, preview_chars ?? undefined)));
    const blocks = [formatFileContexts(files.filter((file) => file !== null))];
    if (selection?.text.trim()) blocks.push(formatSelection(selection));
    return { status: 'completed', context: blocks.filter(Boolean).join('\n\n') };
  });

  server.get('/api/skills', async (request) => {
    const skills = await listSkills(folderSchema.parse(request.query).cwd ?? getWorkspaceRoot());
    return { status: 'ok', ...skills, total: countAll(skills) };
  });

  server.get('/api/mcp', async (request) => {
    const servers = await listMcpServers(folderSchema.parse(request.query).cwd ?? getWorkspaceRoot());
    return { status: 'ok', ...servers, total: countAll(servers) };
  });

  server.get('/api/workspace', async () => ({ workspaceRoot: getWorkspaceRoot(), processCwd: process.cwd() }));

  server.post('/api/workspace', async (request, reply) => {
    const { cwd } = z.object({ cwd: z.string() }).parse(request.body);
    if (!setWorkspaceRoot(cwd)) return reply.code(400).send({ status: 'error', message: 'cwd must be absolute' });
    return { status: 'ok' };
  });
}
