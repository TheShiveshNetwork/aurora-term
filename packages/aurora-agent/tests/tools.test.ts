import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import type { IncomingMessage } from 'node:http';
import * as https from 'node:https';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inWorkspace } from '../src/project/workspace';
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
import { htmlToText } from '../src/tools/html';

vi.mock('node:http', async (load) => ({ ...(await load<typeof http>()), get: vi.fn() }));
vi.mock('node:https', async (load) => ({ ...(await load<typeof https>()), get: vi.fn() }));

interface ToolLike {
  // The context type of Mastra needs far more than a tool looks at.
  execute?: (input: never, context: never) => Promise<unknown>;
}

function run(tool: ToolLike, input: object, resumeData?: object) {
  return inWorkspace(folder, () => tool.execute?.(input as never, { agent: { resumeData } } as never));
}
const approved = (result: object = {}) => ({ approved: true, result });

let folder: string;
const write = (name: string, content: string) => writeFileSync(join(folder, name), content);
const read = (name: string) => readFileSync(join(folder, name), 'utf8');

beforeEach(() => {
  folder = mkdtempSync(join(homedir(), 'tools-'));
  mkdirSync(join(folder, 'src/deep'), { recursive: true });
  mkdirSync(join(folder, 'node_modules'));
  write('index.ts', 'export const greet = 1;');
  write('src/main.ts', 'greet();');
  write('src/deep/view.tsx', 'nothing');
  write('node_modules/lib.ts', 'greet');
});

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
    expect(await run(tool, input, { approved: true, refusal: 'Why' })).toEqual({ success: false, refused: true, error: 'Why' });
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

it('is fast for patterns that hang a RegExp', async () => {
  write('slow.txt', `${'a'.repeat(60)}!`);
  expect(await run(grepSearchTool, { pattern: '(a+)+$', include: 'slow.txt' })).toMatchObject({
    output: 'No matches found',
  });
  expect(compileGlob('*a*a*a*a*a*a*a*b').test('a'.repeat(60))).toBe(false);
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
  const page = 'https://93.184.215.14/';
  let requests: string[];

  /** Answers every request itself, whatever the address is. */
  function respond(status: number, headers: Record<string, string>, body = '') {
    requests = [];
    const get = (url: URL, _options: object, onResponse: (response: IncomingMessage) => void) => {
      requests.push(url.href);
      const response = Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status, headers });
      onResponse(response as unknown as IncomingMessage);
      return new EventEmitter();
    };
    vi.mocked(http.get).mockImplementation(get as never);
    vi.mocked(https.get).mockImplementation(get as never);
  }

  it('converts HTML', async () => {
    respond(200, { 'content-type': 'text/html' }, '<h2>Title</h2><p>A &amp;lt; <a class="c" href="/x">b</a></p>');
    expect(await run(webFetchTool, { url: page })).toEqual({ success: true, content: '## Title\n\nA &lt; [b](/x)' });
    expect(htmlToText('a<script>x</script><STYLE>y</STYLE >b', 'text')).toBe('ab');
    expect(htmlToText('İ'.repeat(20) + '<script>x</script>b', 'text')).toBe('İ'.repeat(20) + 'b');
    expect(htmlToText('<ul><li>1<li>2</ul><a name="n">c</a> 1 < 2', 'markdown')).toBe('- 1\n- 2c 1 < 2');
  });

  it('is fast for a broken page', () => {
    const startedAt = Date.now();
    for (const part of ['<a ', '<script ', '<script>', '<h1>', '<a href="', '<']) htmlToText(part.repeat(200_000), 'markdown');
    expect(Date.now() - startedAt).toBeLessThan(3000);
  });

  it('shortens a long page', async () => {
    respond(200, { 'content-type': 'text/plain' }, 'x'.repeat(100_000));
    expect(await run(webFetchTool, { url: page })).toMatchObject({ content: 'x'.repeat(60_000), truncated: expect.any(String) });
  });

  it('does not reach this machine or the local network', async () => {
    respond(200, {}, 'secret');
    const hosts = [
      ...['127.0.0.1:4096', 'localhost', '192.168.1.1', '2130706433', '192.0.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255'],
      ...['[::1]', '[::ffff:127.0.0.1]', '[64:ff9b::7f00:1]', '[2002:7f00:1::]', '[::7f00:1]', '[::ffff:0:7f00:1]', '[fec0::1]', '[fd00::1]'],
    ];
    for (const host of hosts) expect(await run(webFetchTool, { url: `http://${host}/` }), host).toMatchObject({ success: false });
    expect(await run(webFetchTool, { url: 'file:///etc/passwd' })).toMatchObject({ success: false });
    expect(requests).toEqual([]);
    expect(await run(webFetchTool, { url: 'http://[2606:4700::1111]/' })).toMatchObject({ success: true });
  });

  it('checks where a page redirects to', async () => {
    respond(302, { location: 'http://169.254.169.254/latest' });
    expect(await run(webFetchTool, { url: page })).toMatchObject({ success: false });
    expect(requests).toEqual([page]);
  });
});
