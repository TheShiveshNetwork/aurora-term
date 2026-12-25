import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setWorkspaceRoot } from '../src/project/workspace';
import {
  askUserTool,
  globTool,
  grepSearchTool,
  listDirectoryTool,
  patchFileTool,
  readFileTool,
  searchFilesTool,
  terminalShellTool,
  webFetchTool,
  writeFileTool,
} from '../src/tools';
import { compileGlob } from '../src/tools/glob-pattern';
import { applyPatch } from '../src/tools/patch-file';
import { withWorkingDirectory } from '../src/tools/shell';
import { htmlToText } from '../src/tools/web-fetch';

interface ToolLike {
  // The context type of Mastra needs far more than a tool looks at.
  execute?: (input: never, context: never) => Promise<unknown>;
}

function run(tool: ToolLike, input: object, resumeData?: object) {
  return tool.execute?.(input as never, { agent: { resumeData } } as never);
}
const approved = (result: object = {}) => ({ approved: true, result });

let folder: string;
const write = (name: string, content: string) => writeFileSync(join(folder, name), content);
const read = (name: string) => readFileSync(join(folder, name), 'utf8');

beforeEach(() => {
  folder = mkdtempSync(join(homedir(), 'tools-'));
  setWorkspaceRoot(folder);
  mkdirSync(join(folder, 'src/deep'), { recursive: true });
  mkdirSync(join(folder, 'node_modules'));
  write('index.ts', 'export const greet = 1;');
  write('src/main.ts', 'greet();');
  write('src/deep/view.tsx', 'nothing');
  write('node_modules/lib.ts', 'greet');
});
afterEach(() => vi.unstubAllGlobals());

describe('approval', () => {
  it.each([
    ['write_file', writeFileTool, { path: 'x', content: 'x' }],
    ['patch_file', patchFileTool, { path: 'index.ts', search: 'greet', replace: 'x' }],
    ['shell_terminal', terminalShellTool, { command: 'ls', explanation: '' }],
    ['ask_user', askUserTool, { question: '?' }],
  ])('%s does nothing without it', async (_name, tool, input) => {
    expect(tool.requireApproval).toBe(true);
    expect(await run(tool, input)).toMatchObject({ success: false });
    expect(await run(tool, input, { approved: false })).toMatchObject({ success: false });
    expect(await run(tool, input, { approved: true, refusal: 'Why' })).toEqual({ success: false, error: 'Why' });
    expect(read('index.ts')).toContain('greet');
  });
});

describe('files', () => {
  it('reads and lists', async () => {
    expect(await run(readFileTool, { path: 'index.ts' })).toEqual({ success: true, content: 'export const greet = 1;' });
    expect(await run(readFileTool, { path: 'no.ts' })).toMatchObject({ success: false });
    const { files } = (await run(listDirectoryTool, {})) as { files: unknown[] };
    expect(files).toContainEqual({ name: 'src', isDir: true });
    expect(files).toContainEqual({ name: 'index.ts', isDir: false, size: 23 });
  });

  it('writes into new folders', async () => {
    expect(await run(writeFileTool, { path: 'a/b.txt', content: 'x' }, approved())).toEqual({ success: true });
    expect(read('a/b.txt')).toBe('x');
  });

  it('patches', async () => {
    await run(patchFileTool, { path: 'index.ts', search: 'greet', replace: 'hello' }, approved());
    expect(read('index.ts')).toBe('export const hello = 1;');
    expect(await run(patchFileTool, { path: 'index.ts', search: 'greet', replace: '' }, approved())).toMatchObject({
      success: false,
    });
  });

  it('patches with the line endings of the file, and takes the replacement literally', () => {
    expect(applyPatch('a\r\nb\r\nc', 'a\nb', 'x\ny')).toBe('x\r\ny\r\nc');
    expect(applyPatch('a\r\nb', 'b', 'x\ny')).toBe('a\r\nx\r\ny');
    expect(applyPatch('a\nb', 'b', "$& $' $$")).toBe("a\n$& $' $$");
    expect(applyPatch('a', 'b', 'c')).toBeNull();
  });
});

describe('search', () => {
  it('finds files by glob', async () => {
    const find = async (pattern: string) =>
      ((await run(globTool, { pattern })) as { files: string[] }).files.sort();
    expect(await find('*.ts')).toEqual(['index.ts']);
    expect(await find('**/*.{ts,tsx}')).toEqual(['index.ts', 'src/deep/view.tsx', 'src/main.ts']);
    expect(await find('src/**/*.tsx')).toEqual(['src/deep/view.tsx']);
  });

  it('compiles globs', () => {
    expect(compileGlob('a?c.(x)').test('abc.(x)')).toBe(true);
    expect(compileGlob('a?c').test('a/c')).toBe(false);
    expect(compileGlob('a,b').test('a,b')).toBe(true);
    expect(() => compileGlob('{a')).toThrow();
  });

  it('finds files by name', async () => {
    expect(await run(searchFilesTool, { query: 'MAIN' })).toEqual({
      success: true,
      files: ['src/main.ts'],
      truncated: false,
    });
    expect(await run(searchFilesTool, { query: 'main', path: 'missing' })).toMatchObject({ success: false });
  });

  it('finds text', async () => {
    const { output } = (await run(grepSearchTool, { pattern: 'gre+t', include: '*.ts' })) as { output: string };
    expect(output).toContain('Found 2 matches');
    expect(output).toContain('src/main.ts:\n  Line 1: greet();');
    expect(await run(grepSearchTool, { pattern: 'zzz' })).toMatchObject({ success: true, output: 'No matches found' });
    expect(await run(grepSearchTool, { pattern: '(' })).toMatchObject({ success: false });
  });
});

describe('shell', () => {
  const input = { command: 'ls', explanation: '' };

  it('tells how the command ended', async () => {
    const output = { stdout: 'out', stderr: '', exitCode: 0 };
    expect(await run(terminalShellTool, input, approved(output))).toEqual({ success: true, ...output });
    expect(await run(terminalShellTool, input, approved({ ...output, exitCode: 1 }))).toMatchObject({ success: false });
  });

  it('moves into the directory, whose name cannot run anything', () => {
    const args = (workdir: string) => ({ command: 'ls', workdir });
    expect(withWorkingDirectory(args("/a'; rm x"), false)).toEqual({ command: "cd '/a'\\''; rm x' && ls" });
    expect(withWorkingDirectory(args("C:\\a'b"), true)).toEqual({
      command: "Set-Location -LiteralPath 'C:\\a''b'; if ($?) { ls }",
    });
    expect(withWorkingDirectory({ command: 'ls' })).toEqual({ command: 'ls' });
  });
});

describe('web_fetch', () => {
  const respond = (body: string | null, init: ResponseInit = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)));
  const page = 'https://93.184.215.14/';

  it('converts HTML', async () => {
    respond('<h2>Title</h2><p>A &amp;lt; <a href="/x">b</a></p>', { headers: { 'content-type': 'text/html' } });
    expect(await run(webFetchTool, { url: page })).toEqual({ success: true, content: '## Title\n\nA &lt; [b](/x)' });
    expect(htmlToText('a<script>x</script><style>y</style>', 'text')).toBe('a');
  });

  it('does not reach this machine or the local network', async () => {
    respond('secret');
    const urls = ['http://127.0.0.1:4096/', 'http://localhost/', 'http://[::1]/', 'http://192.168.1.1/', 'http://[::ffff:127.0.0.1]/', 'file:///etc/passwd'];
    for (const url of urls) expect(await run(webFetchTool, { url }), url).toMatchObject({ success: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('checks where a page redirects to', async () => {
    respond(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
    expect(await run(webFetchTool, { url: page })).toMatchObject({ success: false });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
