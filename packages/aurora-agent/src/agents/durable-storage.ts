import * as fs from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { InMemoryStore, type InMemoryDB, type StorageDomains } from '@mastra/core/storage';
import { z } from 'zod';
import { rootLogger } from '../logger';

const log = rootLogger.child({ module: 'storage' });

const DATA_DIR = join(homedir(), '.aurora-agent');
/** Earlier versions kept every suspended run in this one file, which only ever grew. */
const OLD_RUNS_FILE = join(DATA_DIR, 'agentic-loop-workflows.json');

const DAY_MS = 24 * 60 * 60 * 1000;
/** The app has the full transcript, so this only has to be enough to go on with a conversation. */
const MAX_MESSAGES_PER_THREAD = 400;

type Workflow = InMemoryDB['workflows'] extends Map<string, infer T> ? T : never;
type Thread = InMemoryDB['threads'] extends Map<string, infer T> ? T : never;
type Message = InMemoryDB['messages'] extends Map<string, infer T> ? T : never;

// Only what is needed to find an entry. The rest is up to Mastra.
const workflowSchema = z.object({ workflow_name: z.string(), run_id: z.string() });
const threadSchema = z.object({
  thread: z.object({ id: z.string() }),
  messages: z.array(z.object({ id: z.string(), thread_id: z.string() })),
});

/**
 * A folder with one JSON file per entry. The files are a copy of what is in
 * memory, so an entry that cannot be read or written is only logged.
 */
class FileMirror<T> {
  private readonly directory: string;

  constructor(
    name: string,
    maxAgeMs: number,
    private readonly isEntry: (value: unknown) => boolean,
  ) {
    this.directory = join(DATA_DIR, name);
    try {
      fs.mkdirSync(this.directory, { recursive: true });
      for (const file of fs.readdirSync(this.directory)) {
        const path = join(this.directory, file);
        if (Date.now() - fs.statSync(path).mtimeMs > maxAgeMs) fs.unlinkSync(path);
      }
    } catch (error) {
      log.warn('Failed to prepare a storage folder', { directory: this.directory, error: String(error) });
    }
  }

  private pathOf(id: string): string {
    return join(this.directory, `${encodeURIComponent(id)}.json`);
  }

  readAll(): T[] {
    if (!fs.existsSync(this.directory)) return [];
    return fs
      .readdirSync(this.directory)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => {
        try {
          const entry: unknown = JSON.parse(fs.readFileSync(join(this.directory, file), 'utf8'));
          if (!this.isEntry(entry)) throw new Error('It has the wrong format');
          return [entry as T];
        } catch (error) {
          log.warn('Ignored a damaged file', { file, error: String(error) });
          return [];
        }
      });
  }

  /** Saves an entry, or deletes it when there is none. */
  write(id: string, entry: T | undefined) {
    const path = this.pathOf(id);
    try {
      if (entry === undefined) {
        fs.rmSync(path, { force: true });
        return;
      }
      fs.writeFileSync(`${path}.tmp`, JSON.stringify(entry), 'utf8');
      fs.renameSync(`${path}.tmp`, path);
    } catch (error) {
      log.warn('Failed to save an entry', { id, error: String(error) });
    }
  }
}

type Hooks<T> = { [K in keyof T]?: T[K] extends (...args: infer A) => unknown ? (...args: A) => () => void : never };

/**
 * Calls a hook before the method with the same name, and what the hook returns
 * after it. A proxy keeps all other methods as they are.
 */
function withHooks<T extends object>(store: T, hooks: Hooks<T>): T {
  return new Proxy(store, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      const hook: unknown = Reflect.get(hooks, property);
      if (typeof hook !== 'function') return value.bind(target);
      return async (...args: unknown[]) => {
        const finish: unknown = hook(...args);
        const result: unknown = await value.apply(target, args);
        if (typeof finish === 'function') finish();
        return result;
      };
    },
  });
}

/** The maps in which `InMemoryStore` keeps its data. They have no public accessor. */
function databaseOf(store: object): InMemoryDB {
  return (store as { db: InMemoryDB }).db;
}

function mirrorWorkflows(store: NonNullable<StorageDomains['workflows']>) {
  const { workflows } = databaseOf(store);
  const files = new FileMirror<Workflow>('runs', 7 * DAY_MS, (run) => workflowSchema.safeParse(run).success);
  try {
    fs.rmSync(OLD_RUNS_FILE, { force: true });
  } catch (error) {
    log.warn('Failed to delete the old file of the runs', { error: String(error) });
  }
  for (const run of files.readAll()) workflows.set(`${run.workflow_name}-${run.run_id}`, run);

  const save = ({ workflowName, runId }: { workflowName: string; runId: string }) => {
    const id = `${workflowName}-${runId}`;
    return () => files.write(id, workflows.get(id));
  };
  return withHooks(store, {
    persistWorkflowSnapshot: save,
    updateWorkflowResults: save,
    updateWorkflowState: save,
    deleteWorkflowRunById: save,
  });
}

function mirrorMemory(store: NonNullable<StorageDomains['memory']>) {
  const { threads, messages } = databaseOf(store);
  const files = new FileMirror<{ thread: Thread; messages: Message[] }>(
    'threads',
    45 * DAY_MS,
    (entry) => threadSchema.safeParse(entry).success,
  );
  for (const saved of files.readAll()) {
    threads.set(saved.thread.id, saved.thread);
    for (const message of saved.messages) messages.set(message.id, message);
  }

  const save = (threadId: string) => {
    const thread = threads.get(threadId);
    const ofThread = [...messages.values()].filter((message) => message.thread_id === threadId);
    files.write(threadId, thread && { thread, messages: ofThread.slice(-MAX_MESSAGES_PER_THREAD) });
  };
  const saveEach = (threadIds: Iterable<string | undefined>) => {
    const affected = new Set(threadIds);
    return () => {
      for (const threadId of affected) if (threadId) save(threadId);
    };
  };
  const threadOf = (messageId: string) => messages.get(messageId)?.thread_id;
  return withHooks(store, {
    saveThread: ({ thread }) => saveEach([thread.id]),
    updateThread: ({ id }) => saveEach([id]),
    deleteThread: ({ threadId }) => saveEach([threadId]),
    saveMessages: ({ messages: saved }) => saveEach(saved.map((message) => message.threadId)),
    updateMessages: ({ messages: updated }) =>
      saveEach(updated.flatMap(({ id, threadId }) => [threadOf(id), threadId])),
    deleteMessages: (ids) => saveEach(ids.map(threadOf)),
  });
}

/**
 * Keeps suspended runs and conversations on the disk, so that both survive when
 * the agent restarts: a tool call can still be approved, and the agent still
 * knows what was said.
 */
export class DurableInMemoryStore extends InMemoryStore {
  constructor(config: { id: string }) {
    super(config);
    const { workflows, memory } = this.stores;
    if (workflows) this.stores.workflows = mirrorWorkflows(workflows);
    if (memory) this.stores.memory = mirrorMemory(memory);
  }
}
