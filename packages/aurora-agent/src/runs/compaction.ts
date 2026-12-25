import { chatAgent } from '../agents/chat-agent';
import { auraMemory, RESOURCE_ID } from '../agents/memory';
import { resolveModel } from '../agents/models';
import { rootLogger } from '../logger';
import { errorMessage, isTooLong } from './errors';

const log = rootLogger.child({ module: 'compaction' });

/** About 16,000 tokens. */
const MAX_HISTORY_CHARS = 64_000;
/** The end of what the summary is made of. */
const MAX_TRANSCRIPT_CHARS = 100_000;
/** For the call and the result of a tool. */
const MAX_PART_CHARS = 2000;
/** Without a summary, these stay. */
const KEPT_MESSAGES = 10;

type StoredMessage = Awaited<ReturnType<typeof auraMemory.recall>>['messages'][number];

function readMessage({ role, content }: StoredMessage, maxPartChars: number): string {
  const parts = content.parts.map((part) =>
    part.type === 'text' ? part.text : JSON.stringify(part).slice(0, maxPartChars),
  );
  return `${role.toUpperCase()}: ${parts.join('\n')}`;
}

function measure(messages: StoredMessage[]): number {
  return messages.reduce((total, message) => total + readMessage(message, Infinity).length, 0);
}

async function summarize(messages: StoredMessage[], model: string | undefined, signal: AbortSignal): Promise<string> {
  const transcript = messages.map((message) => readMessage(message, MAX_PART_CHARS)).join('\n\n');
  const { text } = await chatAgent.generate(
    'Summarize the following terminal and developer session transcript. Preserve all key details: ' +
      'the current working directory, previous actions and their outcomes, modified file paths, errors, ' +
      `and pending items. Be concise but precise.\n\nTranscript:\n${transcript.slice(-MAX_TRANSCRIPT_CHARS)}`,
    { abortSignal: signal, ...(model && { model: await resolveModel('balanced', model) }) },
  );
  return text.trim();
}

/** Replaces a history that got too long by a summary, or else drops its oldest messages. */
export async function compactThread(threadId: string, model: string | undefined, signal: AbortSignal) {
  try {
    const { messages } = await auraMemory.recall({ threadId, resourceId: RESOURCE_ID, perPage: false });
    if (measure(messages) <= MAX_HISTORY_CHARS) return;

    const summary = await summarize(messages, model, signal).catch((error) => {
      // After any other error, the summary can be written later.
      if (!isTooLong(error)) throw error;
      return '';
    });
    // An aborted call resolves to an empty text.
    signal.throwIfAborted();
    // It is saved first, so that nothing is lost if one of the two fails.
    if (summary) await saveSummary(threadId, summary);
    const outdated = summary ? messages : messages.slice(0, -KEPT_MESSAGES);
    await auraMemory.deleteMessages(outdated.map(({ id }) => id));
    log.info('Compacted a history', { threadId, messages: outdated.length });
  } catch (error) {
    if (signal.aborted) return;
    log.warn('Failed to compact a history', { threadId, error: errorMessage(error) });
  }
}

async function saveSummary(threadId: string, summary: string) {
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
          parts: [{ type: 'text', text: `[SESSION CONTEXT COMPACTED]\nSummary of the session so far:\n\n${summary}` }],
        },
      },
    ],
  });
}
