import * as fs from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';
import { z } from 'zod';
import { rootLogger } from '../logger';

const log = rootLogger.child({ module: 'mcp-servers' });

type Source = 'project' | 'global';

const PROJECT_FILES = [
  '.agents/mcp_config.json',
  '.mcp.json',
  'opencode.json',
  '.opencode/opencode.json',
  '.opencode/opencode.jsonc',
];
const GLOBAL_FILES = ['.agents/mcp_config.json', '.config/opencode/opencode.json', '.config/opencode/opencode.jsonc'];

const serverSchema = z.object({
  type: z.string().optional().catch(undefined),
  command: z.string().optional().catch(undefined),
  args: z.array(z.coerce.string()).optional().catch(undefined),
  url: z.string().optional().catch(undefined),
  description: z.string().optional().catch(undefined),
});
const configSchema = z.object({ mcpServers: z.record(z.unknown()).optional(), mcp: z.record(z.unknown()).optional() });

/** Removes comments and trailing commas, but nothing inside of strings. */
export function stripJsonComments(text: string): string {
  return text
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (match) => (match.startsWith('"') ? match : ''))
    .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (match) => (match === ',' ? '' : match));
}

async function readServers(filePath: string, source: Source) {
  const text = await fs.readFile(filePath, 'utf8').catch(() => null);
  if (text === null) return [];
  try {
    const config = configSchema.parse(JSON.parse(stripJsonComments(text)));
    return Object.entries(config.mcpServers ?? config.mcp ?? {}).flatMap(([name, value]) => {
      const server = serverSchema.safeParse(value);
      if (!server.success) return [];
      return [{ name, source, ...server.data, type: server.data.type ?? (server.data.url ? 'http' : 'stdio') }];
    });
  } catch (error) {
    log.warn('Ignored a broken configuration of MCP servers', { filePath, error: String(error) });
    return [];
  }
}

export async function listMcpServers(root: string) {
  const readAll = async (folder: string, files: string[], source: Source) =>
    (await Promise.all(files.map((file) => readServers(path.join(folder, file), source)))).flat();
  const [project, global] = await Promise.all([
    readAll(root, PROJECT_FILES, 'project'),
    readAll(homedir(), GLOBAL_FILES, 'global'),
  ]);
  return { project, global };
}
