import { Mastra } from '@mastra/core';
import { ConsoleLogger } from '@mastra/core/logger';
import { chatAgent } from './agents/chat-agent';
import { codeCompletionAgent } from './agents/code-completion-agent';
import { developerBuildAgent } from './agents/developer-build-agent';
import { developerPlanAgent } from './agents/developer-plan-agent';
import { memoryStorage } from './agents/memory';
import { terminalAgent } from './agents/terminal-agent';

/** Connects the agents to the storage from which a suspended run is resumed. */
export const mastra = new Mastra({
  // Below this level it prints whole conversations.
  logger: new ConsoleLogger({ name: 'mastra', level: 'warn' }),
  agents: { terminalAgent, developerPlanAgent, developerBuildAgent, codeCompletionAgent, chatAgent },
  storage: memoryStorage,
});
