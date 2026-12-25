import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const DEFAULT_PREVIEW_CHARS = 500;

interface FileContext {
  path: string;
  size: number;
  preview: string;
}

export interface Selection {
  path: string;
  startLine: number;
  endLine: number;
  text: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Reads the start of a file. Returns null when there is no such file. */
export async function readFileContext(
  filePath: string,
  root: string,
  previewChars = DEFAULT_PREVIEW_CHARS,
): Promise<FileContext | null> {
  const fullPath = path.resolve(root, filePath);
  let file: fs.FileHandle | null = null;
  try {
    file = await fs.open(fullPath, 'r');
    const stats = await file.stat();
    if (!stats.isFile()) return null;
    // A character has up to four bytes in UTF-8.
    const buffer = Buffer.alloc(Math.min(stats.size, previewChars * 4));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const text = buffer.toString('utf8', 0, bytesRead);
    const isComplete = bytesRead === stats.size && text.length <= previewChars;
    const preview = isComplete ? text : `${text.slice(0, previewChars)}\n… [truncated]`;
    return { path: fullPath, size: stats.size, preview: text.includes('\0') ? '<binary file>' : preview };
  } catch {
    return null;
  } finally {
    await file?.close();
  }
}

/** Keeps the text of a file from ending the code block around it. */
function escapeFences(text: string): string {
  return text.replaceAll('```', '``\u200b`');
}

export function formatFileContexts(contexts: FileContext[]): string {
  if (contexts.length === 0) return '';
  const files = contexts.map(({ path: filePath, size, preview }) =>
    [`- ${filePath} - ${formatSize(size)}`, '  Preview:', '  ```', escapeFences(preview), '  ```'].join('\n'),
  );
  return [
    '[FILE CONTEXT]',
    'The following files are open in the editor and relevant to this task. Only metadata',
    'and a short preview are provided here - use read_file to inspect full contents.',
    'If the task asks you to modify these files, you are expected to actually make the',
    'change: use patch_file for targeted edits or write_file for new/rewritten files,',
    'targeting the exact paths listed above.',
    ...files,
    '[/FILE CONTEXT]',
  ].join('\n');
}

export function formatSelection({ path: filePath, startLine, endLine, text }: Selection): string {
  const lines = text.split('\n').map((line, index) => `  ${String(startLine + index).padStart(4)} | ${line}`);
  return [
    '[SELECTED LINES]',
    `The user has selected lines ${startLine}-${endLine} of:`,
    `  ${filePath}`,
    'These are the exact lines the user is referring to. Focus all edits on this selection:',
    '```',
    escapeFences(lines.join('\n')),
    '```',
    '[/SELECTED LINES]',
  ].join('\n');
}
