import { chatAgent } from '../agents/chat-agent';
import { auraMemory, RESOURCE_ID } from '../agents/memory';
import { rootLogger } from '../logger';
import { errorMessage } from './errors';

const log = rootLogger.child({ module: 'compaction' });

/** About 16,000 tokens. */
const MAX_HISTORY_CHARS = 64_000;

type StoredMessage = Awaited<ReturnType<typeof auraMemory.recall>>['messages'][number];

function readMessage({ role, content }: StoredMessage): string {
  const parts = content.parts.map((part) => (part.type === 'text' ? part.text : JSON.stringify(part)));
  return `${role.toUpperCase()}: ${parts.join('\n')}`;
}

/** Replaces a history that got too long by a summary. Without one, the history stays as it is. */
export async function compactThread(threadId: string, signal: AbortSignal) {
  try {
    const { messages } = await auraMemory.recall({ threadId, resourceId: RESOURCE_ID, perPage: false });
    const transcript = messages.map(readMessage).join('\n\n');
    if (transcript.length <= MAX_HISTORY_CHARS) return;

    const { text } = await chatAgent.generate(
      'Summarize the following terminal and developer session transcript. Preserve all key details: ' +
        'the current working directory, previous actions and their outcomes, modified file paths, errors, ' +
        `and pending items. Be concise but precise.\n\nTranscript:\n${transcript}`,
      { abortSignal: signal },
    );
    if (!text.trim()) return;

    // The summary comes first, so that nothing is lost if one of the two fails.
    await auraMemory.saveMessages({
      messages: [
        {
          id: crypto.randomUUID(),
          threadId,
          resourceId: RESOURCE_ID,
          role: 'user',
          createdAt: new Date(),
          content: {
            format: 2,
            parts: [{ type: 'text', text: `[SESSION CONTEXT COMPACTED]\nSummary of the session so far:\n\n${text}` }],
          },
        },
      ],
    });
    await auraMemory.deleteMessages(messages.map(({ id }) => id));
    log.info('Compacted a history', { threadId, messages: messages.length });
  } catch (error) {
    log.warn('Failed to compact a history', { threadId, error: errorMessage(error) });
  }
}
