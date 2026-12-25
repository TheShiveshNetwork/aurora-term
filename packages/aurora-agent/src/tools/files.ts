import type { Dirent } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { resolvePath } from '../project/workspace';

/** More than a model can make use of. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const IGNORED_FOLDERS = new Set(['node_modules', '.git', 'dist', 'target']);

export function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export async function readTextFile(filePath: string): Promise<string> {
  const { size } = await fs.stat(filePath).catch((error: unknown) => {
    throw isMissing(error) ? new Error(`File not found: ${filePath}`) : error;
  });
  if (size > MAX_FILE_BYTES) {
    throw new Error(`The file is too large to read (${size} bytes). Search it with grep_search instead.`);
  }
  return fs.readFile(filePath, 'utf8');
}

export async function resolveDirectory(directory: string): Promise<string> {
  const fullPath = resolvePath(directory);
  const stats = await fs.stat(fullPath).catch(() => null);
  if (!stats?.isDirectory()) throw new Error(`Directory not found: ${directory}`);
  return fullPath;
}

/** The files below a directory, as paths relative to it with forward slashes. Skips what cannot be read. */
export async function* walkFiles(root: string, directory = ''): AsyncGenerator<string> {
  const entries: Dirent[] = await fs.readdir(path.join(root, directory), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const relativePath = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!IGNORED_FOLDERS.has(entry.name)) yield* walkFiles(root, relativePath);
    } else {
      yield relativePath;
    }
  }
}

/** Takes the first `limit` items, and tells whether there are more. */
export async function takeFirst(items: AsyncIterable<string>, limit: number) {
  const files: string[] = [];
  for await (const item of items) {
    if (files.length === limit) return { files, truncated: true };
    files.push(item);
  }
  return { files, truncated: false };
}
