import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configureLogger } from '../src/logger';
import { auraMemory } from '../src/agents/memory';
import { updateRuntimeSettings } from '../src/runtime-settings';
import { createServer } from '../src/server';
import { FakeModel, type Reply } from './support/fake-model';

const model = new FakeModel();
const server = createServer('secret');
const folder = mkdtempSync(join(homedir(), 'project-'));

const done = (message: string): Reply => ({ text: JSON.stringify({ status: 'completed', message }) });

async function call(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) {
  const response = await server.inject({ method, url, payload, headers: { authorization: 'Bearer secret' } });
  return response.json();
}

function step(session: string, replies: Reply[], extra: object = {}) {
  model.replies.push(...replies);
  return call('POST', '/api/step', {
    session_id: session,
    goal: 'Do it',
    agent_type: 'developer',
    mode: 'build',
    last_output: null,
    model: null,
    ...extra,
  });
}

function answer(kind: 'approve' | 'decline', session: string, run: object, replies: Reply[], extra: object = {}) {
  model.replies.push(...replies);
  const { runId, toolCallId } = run as { runId: string; toolCallId: string };
  return call('POST', `/api/tool/${kind}`, { session_id: session, agent_type: 'developer', runId, toolCallId, ...extra });
}

beforeAll(async () => {
  configureLogger({ level: 'error', pretty: false });
  updateRuntimeSettings({
    ACTIVE_AI_PROVIDER: 'gpt-oss',
    GPT_OSS_BASE_URL: await model.start(),
    ACTIVE_AI_MODEL_FAST: 'fast',
    ACTIVE_AI_MODEL_BALANCED: 'balanced',
    ACTIVE_AI_MODEL_POWERFUL: 'powerful',
  });
});

beforeEach(() => {
  model.replies.length = 0;
  model.requests.length = 0;
});

afterAll(async () => {
  model.stop();
  await server.close();
});

describe('access', () => {
  it('needs the token', async () => {
    const response = await server.inject({ method: 'GET', url: '/global/health' });
    expect(response.statusCode).toBe(401);
    expect(await call('GET', '/global/health')).toEqual({ status: 'ok' });
  });

  it('refuses a request without the required fields', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/api/step',
      payload: { goal: 'x' },
      headers: { authorization: 'Bearer secret' },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('a run', () => {
  it('completes, and shows the thoughts', async () => {
    const text = JSON.stringify({ status: 'completed', message: 'Hi', planning: 'I greet', conclusion: 'Greeted' });
    expect(await step('plain', [{ text }])).toMatchObject({ status: 'completed', message: 'Hi' });
    expect(await call('GET', '/api/thinking?thread=plain')).toEqual({
      status: 'ok',
      planning: 'I greet',
      conclusion: 'Greeted',
    });
    expect(model.requests[0]?.model).toBe('powerful');
  });

  it('uses the model that was chosen for the session, also after an approval', async () => {
    const run = await step('model', [{ tool: 'read_file', args: { path: 'x' } }], { model: 'mine' });
    await answer('approve', 'model', run, [done('ok')], { model: 'mine' });
    expect(model.requests.map((request) => request.model)).toEqual(['mine', 'mine']);
  });

  it('reads a file only after the app approves', async () => {
    const path = join(folder, 'a.txt');
    writeFileSync(path, 'CONTENT');
    const run = await step('read', [{ tool: 'read_file', args: { path } }]);
    expect(run).toMatchObject({ status: 'requires_approval', toolName: 'read_file', args: { path } });
    expect(await answer('approve', 'read', run, [done('Read')])).toMatchObject({ message: 'Read' });
    expect(model.lastMessage()).toContain('CONTENT');
  });

  it('writes a file only after the app approves', async () => {
    const path = join(folder, 'w.txt');
    const run = await step('write', [{ tool: 'write_file', args: { path, content: 'NEW' } }]);
    expect(existsSync(path)).toBe(false);
    await answer('approve', 'write', run, [done('Written')], { resumeData: { approved: true } });
    expect(readFileSync(path, 'utf8')).toBe('NEW');
  });

  it('does not write when the user declines', async () => {
    const path = join(folder, 'declined.txt');
    const run = await step('decline', [{ tool: 'write_file', args: { path, content: 'NEW' } }]);
    expect(await answer('decline', 'decline', run, [done('Fine')])).toMatchObject({ message: 'Fine' });
    expect(existsSync(path)).toBe(false);
    expect(model.lastMessage()).toContain('not approved');
  });

  it('tells the model why the app refuses a call', async () => {
    const path = join(folder, 'refused.txt');
    const run = await step('refuse', [{ tool: 'write_file', args: { path, content: 'NEW' } }]);
    await answer('decline', 'refuse', run, [done('Fine')], { feedback: 'Do not repeat it' });
    expect(existsSync(path)).toBe(false);
    expect(model.lastMessage()).toContain('Do not repeat it');
  });

  it('gives the model the result of a command, and the next command to the app', async () => {
    const args = { command: 'ls', explanation: 'x', workdir: '/tmp/a' };
    const run = await step('shell', [{ tool: 'shell_developer', args }]);
    expect(run.args.command).toContain('/tmp/a');
    expect(run.args.workdir).toBeUndefined();
    const next = await answer('approve', 'shell', run, [{ text: '{"status":"executing","command":"dir"}' }], {
      resumeData: { approved: true, stdout: 'LISTING', stderr: '', exitCode: 0 },
    });
    expect(next).toMatchObject({ status: 'executing', command: 'dir' });
    expect(model.lastMessage()).toContain('LISTING');
  });

  it('gives the model the answer of the user', async () => {
    const run = await step('ask', [{ tool: 'ask_user', args: { question: 'Which?' } }]);
    await answer('approve', 'ask', run, [done('Ok')], { resumeData: { approved: true, answer: 'The left one' } });
    expect(model.lastMessage()).toContain('The left one');
  });

  it('reports a file change that failed', async () => {
    const args = { path: join(folder, 'missing.txt'), search: 'a', replace: 'b' };
    const run = await step('patch', [{ tool: 'patch_file', args }]);
    const outcome = await answer('approve', 'patch', run, [done('Changed')], { resumeData: { approved: true } });
    expect(outcome.message).toContain('Changed');
    expect(outcome.message).toContain('File not found');
  });

  it('repairs an answer in the wrong format, also after an approval', async () => {
    expect(await step('repair', [{ text: 'Just prose' }, done('Repaired')])).toMatchObject({ message: 'Repaired' });
    const run = await step('repair', [{ tool: 'read_file', args: { path: 'x' } }]);
    expect(await answer('approve', 'repair', run, [{ text: 'Prose' }, done('Again')])).toMatchObject({
      message: 'Again',
    });
  });

  it('shows prose when the model never uses the format', async () => {
    const replies = Array.from({ length: 5 }, (): Reply => ({ text: 'Just prose' }));
    expect(await step('prose', replies)).toEqual({ status: 'completed', message: 'Just prose' });
    expect(model.requests).toHaveLength(5);
  });

  it('goes on when the connection fails after a tool has run', async () => {
    const path = join(folder, 'once.txt');
    writeFileSync(path, 'a');
    const run = await step('retry', [{ tool: 'patch_file', args: { path, search: 'a', replace: 'aa' } }]);
    const outcome = await answer('approve', 'retry', run, [{ status: 503 }, done('Changed')], {
      resumeData: { approved: true },
    });
    expect(outcome).toMatchObject({ status: 'completed', message: 'Changed' });
    expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain('patch_file');
    expect(readFileSync(path, 'utf8')).toBe('aa');
  });

  it('does not take a refusal for a failed write', async () => {
    const run = await step('refused', [{ tool: 'write_file', args: { path: join(folder, 'r'), content: 'NEW' } }]);
    const { message } = await answer('decline', 'refused', run, [done('Fine')], { feedback: 'Do not repeat it' });
    expect(message).toBe('Fine');
  });

  it('asks again when the envelope has no answer', async () => {
    const empty = { text: '{"status":"completed","planning":"I think"}' };
    expect(await step('empty', [empty, done('Now')])).toMatchObject({ message: 'Now' });
  });

  it('stops, and does not try again', async () => {
    const run = step('stop', Array.from({ length: 20 }, (): Reply => ({ status: 503 })));
    await expect.poll(() => model.requests.length).toBeGreaterThan(0);
    expect(await call('POST', '/api/run/stop', { thread_id: 'stop' })).toEqual({ status: 'ok', stopped: true });
    expect((await run).status).toBe('error');
    const { length } = model.requests;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(model.requests).toHaveLength(length);
  });

  it('says that an approval came too late', async () => {
    const outcome = await answer('approve', 'late', { runId: 'gone', toolCallId: 'x' }, []);
    expect(outcome).toMatchObject({ status: 'error' });
    expect(outcome.message).toContain('Send your request again');
  });
});

describe('storage', () => {
  const runs = () => readdirSync(join(homedir(), '.aurora-agent', 'runs'));

  it('drops a suspended run once nobody can answer it', async () => {
    const { runId } = await step('abandon', [{ tool: 'read_file', args: { path: 'x' } }]);
    expect(runs().some((file) => file.includes(runId))).toBe(true);
    await step('abandon', [done('New goal')]);
    expect(runs().some((file) => file.includes(runId))).toBe(false);
  });

  it('forgets a thread', async () => {
    await step('forget', [done('Remember this')]);
    const file = join(homedir(), '.aurora-agent', 'threads', 'forget.json');
    expect(readFileSync(file, 'utf8')).toContain('Remember this');
    await call('DELETE', '/api/memory/thread/forget');
    expect(existsSync(file)).toBe(false);
    expect(await call('GET', '/api/thinking?thread=forget')).toMatchObject({ planning: '', conclusion: '' });
  });

  it('replaces a long history by a summary', async () => {
    await step('long', [done(`START ${'x'.repeat(70_000)}`)]);
    model.replies.push({ text: 'THE SUMMARY' });
    expect(await step('long', [done('Next')])).toMatchObject({ message: 'Next' });
    const history = JSON.stringify(model.requests.at(-1)?.messages);
    expect(history).toContain('THE SUMMARY');
    expect(history).not.toContain('START');
    const { messages } = await auraMemory.recall({ threadId: 'long', perPage: false });
    expect(messages.length).toBeLessThanOrEqual(3);
  });
});

it('drops the oldest messages when a long history cannot be summarized', async () => {
  for (let round = 0; round < 8; round++) await step('full', [done(`ROUND ${round} ${'x'.repeat(7000)}`)]);
  await step('full', [done('x'.repeat(30_000))]);
  model.replies.push({ text: ' ' });
  await step('full', [done('Next')]);
  const { messages } = await auraMemory.recall({ threadId: 'full', perPage: false });
  expect(messages.length).toBeLessThanOrEqual(12);
  expect(JSON.stringify(messages)).toContain('ROUND 7');
});

it('keeps the history when the provider fails', async () => {
  for (let round = 0; round < 8; round++) await step('broken', [done(`ROUND ${round} ${'x'.repeat(7000)}`)]);
  await step('broken', [done('x'.repeat(30_000))]);
  model.replies.push({ status: 401 });
  await step('broken', [done('Next')]);
  const { messages } = await auraMemory.recall({ threadId: 'broken', perPage: false });
  expect(JSON.stringify(messages)).toContain('ROUND 0');
});

describe('questions', () => {
  it('knows the rules of the project', async () => {
    const project = mkdtempSync(join(homedir(), 'rules-'));
    writeFileSync(join(project, 'AGENT.md'), 'USE TABS');
    for (const [url, body] of [
      ['/api/btw', { message: 'Why?' }],
      ['/api/inline-complete', { context_before: 'let a' }],
    ] as const) {
      model.replies.push({ text: 'x' });
      await call('POST', url, { ...body, workspace: project });
      expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain('USE TABS');
    }
  });

  it('answers next to a run, also in prose', async () => {
    model.replies.push({ text: 'Because.' });
    expect(await call('POST', '/api/btw', { message: 'Why?', model: 'mine' })).toEqual({
      status: 'completed',
      message: 'Because.',
    });
    expect(model.requests[0]?.model).toBe('mine');
  });

  it('completes code', async () => {
    model.replies.push({ text: ' + 1;' });
    expect(await call('POST', '/api/inline-complete', { context_before: 'let a = 1', language: 'ts' })).toEqual({
      status: 'completed',
      completion: '+ 1;',
    });
    expect(model.requests[0]?.model).toBe('fast');
  });

  it('names a session', async () => {
    model.replies.push({ text: 'Title: "fix login bug."' });
    expect(await call('POST', '/api/session/title', { goal: 'the login fails', model: null })).toEqual({
      status: 'ok',
      title: 'Fix Login Bug',
    });
  });
});

describe('project', () => {
  it('resolves relative paths against the workspace', async () => {
    writeFileSync(join(folder, 'b.txt'), 'IN THE WORKSPACE');
    const { context } = await call('POST', '/api/file/context', { paths: ['b.txt'], cwd: folder });
    expect(context).toContain('IN THE WORKSPACE');
    const run = await step('relative', [{ tool: 'read_file', args: { path: 'b.txt' } }], { workspace: folder });
    await answer('approve', 'relative', run, [done('ok')], { workspace: folder });
    expect(model.lastMessage()).toContain('IN THE WORKSPACE');
  });

  it('keeps the projects of two windows apart', async () => {
    const other = mkdtempSync(join(homedir(), 'other-'));
    const write = (content: string) => [{ tool: 'write_file', args: { path: 'same.txt', content } }];
    const mine = await step('mine', write('MINE'), { workspace: folder });
    const theirs = await step('theirs', write('THEIRS'), { workspace: other });
    await answer('approve', 'mine', mine, [done('ok')], { workspace: folder });
    await answer('approve', 'theirs', theirs, [done('ok')], { workspace: other });
    expect(readFileSync(join(folder, 'same.txt'), 'utf8')).toBe('MINE');
    expect(readFileSync(join(other, 'same.txt'), 'utf8')).toBe('THEIRS');
  });

  it('gives the agents the rules of the project', async () => {
    writeFileSync(join(folder, 'AGENT.md'), 'ALWAYS USE TABS');
    await step('rules', [done('ok')], { workspace: folder });
    expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain('ALWAYS USE TABS');
  });
});
