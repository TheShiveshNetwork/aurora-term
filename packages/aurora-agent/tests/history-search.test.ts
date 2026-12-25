import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { historySearchTool } from '../src/tools';

const isWindows = process.platform === 'win32';
const folder = isWindows ? join(homedir(), 'Microsoft', 'Windows', 'PowerShell', 'PSReadLine') : homedir();
const file = join(folder, isWindows ? 'ConsoleHost_history.txt' : '.zsh_history');

function search(query: string, limit?: number) {
  return historySearchTool.execute?.({ query, limit } as never, {} as never);
}

describe('history_search', () => {
  beforeEach(() => {
    vi.stubEnv('APPDATA', homedir());
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, ['git status', 'cargo test', ': 1721111111:0;pnpm build', 'git status'].join('\n'));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('finds each command once, in any letter case', async () => {
    expect(await search('GIT')).toEqual({ success: true, results: ['git status'] });
  });

  it('starts with the newest one and respects the limit', async () => {
    expect(await search('', 2)).toEqual({ success: true, results: ['git status', 'pnpm build'] });
  });

  it('succeeds when nothing matches', async () => {
    expect(await search('missing')).toEqual({ success: true, results: [] });
  });
});
