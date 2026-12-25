import { Memory } from '@mastra/memory';
import { DurableInMemoryStore } from './durable-storage';

/** Every thread belongs to the one user of the app. */
export const RESOURCE_ID = 'aurora-user';

export const memoryStorage = new DurableInMemoryStore({ id: 'aura-memory' });

export const auraMemory = new Memory({
  storage: memoryStorage,
  options: {
    lastMessages: 20,
    // The store has no table for the working memory of a resource.
    workingMemory: { enabled: true, scope: 'thread' },
  },
});
