import * as fs from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';
import { z } from 'zod';
import { defineTool } from './define-tool';

function historyFiles(): string[] {
  const home = homedir();
  if (process.platform !== 'win32') {
    return ['.zsh_history', '.bash_history', '.local/share/fish/fish_history'].map((file) => path.join(home, file));
  }
  const appData = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
  const folders = [path.join(appData, 'Microsoft', 'Windows', 'PowerShell'), path.join(home, 'Documents', 'PowerShell')];
  return folders.map((folder) => path.join(folder, 'PSReadLine', 'ConsoleHost_history.txt'));
}

/** The first history that exists is the one of the preferred shell. */
async function readHistory(): Promise<string> {
  for (const file of historyFiles()) {
    const text = await fs.readFile(file, 'utf8').catch(() => null);
    if (text !== null) return text;
  }
  return '';
}

function readCommand(line: string): string {
  return line
    .trim()
    .replace(/^: \d+:\d+;/, '') // zsh, with its extended history
    .replace(/^- cmd: /, '') // fish
    .trim();
}

export const historySearchTool = defineTool({
  id: 'history_search',
  description: 'Search shell command history to find previously run commands.',
  input: z.object({
    query: z.string().describe('Search query or substring to match in history.'),
    limit: z.number().int().positive().default(10).describe('Maximum number of matching commands to return.'),
  }),
  execute: async ({ query, limit }) => {
    const commands = (await readHistory()).split(/\r?\n/).map(readCommand).filter(Boolean);
    // A set keeps the first of several equal commands, which is the newest one here.
    const newestFirst = [...new Set(commands.reverse())];
    const matches = newestFirst.filter((command) => command.toLowerCase().includes(query.toLowerCase()));
    return { results: matches.slice(0, limit) };
  },
});
