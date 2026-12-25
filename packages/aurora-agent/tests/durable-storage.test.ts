import { mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DurableInMemoryStore } from '../src/agents/durable-storage';

const FOLDER = join(homedir(), '.aurora-agent', 'threads');
const pathOf = (id: string) => join(FOLDER, `${id}.json`);

async function openMemory() {
  const memory = await new DurableInMemoryStore({ id: 'test' }).getStore('memory');
  if (!memory) throw new Error('There is no memory');
  return memory;
}

async function saveThread(id: string) {
  const memory = await openMemory();
  const createdAt = new Date();
  await memory.saveThread({ thread: { id, resourceId: 'user', title: '', createdAt, updatedAt: createdAt, metadata: {} } });
  await memory.saveMessages({
    messages: ['1', '2'].map((number) => ({
      id: `${id}-${number}`,
      threadId: id,
      resourceId: 'user',
      role: 'user',
      createdAt,
      content: { format: 2, parts: [{ type: 'text', text: `Message ${number}` }] },
    })),
  });
}

it('keeps a conversation over a restart, and ignores damaged files', async () => {
  await saveThread('kept');
  writeFileSync(pathOf('empty'), '{}');
  writeFileSync(pathOf('broken'), '{"thread":');
  mkdirSync(pathOf('folder'), { recursive: true });
  const { messages } = await (await openMemory()).listMessages({ threadId: 'kept', perPage: false });
  expect(messages.map(({ id }) => id).sort()).toEqual(['kept-1', 'kept-2']);
});

it('only saves the thread that changed, so that the others can expire', async () => {
  await saveThread('old');
  await saveThread('new');
  const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  utimesSync(pathOf('old'), lastWeek, lastWeek);
  await (await openMemory()).deleteMessages(['new-1']);
  expect(readFileSync(pathOf('new'), 'utf8')).not.toContain('Message 1');
  expect(statSync(pathOf('old')).mtimeMs).toBeLessThan(Date.now() - 1000);
});
