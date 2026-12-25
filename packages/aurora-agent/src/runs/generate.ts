import type { MastraModelOutput } from '@mastra/core/stream';
import { rootLogger } from '../logger';
import type { Envelope } from './envelope';
import { errorMessage, isRateLimit, isTransient } from './errors';
import { appendThinking, discardStep } from './thinking';

const log = rootLogger.child({ module: 'generate' });

const MAX_RETRIES = 4;

type ModelStream = MastraModelOutput<Envelope>;

export interface SuspendedCall {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
}

export interface Generation {
  text: string;
  /** The answer has passed the schema already. */
  isValidated: boolean;
  /** The answer ends with tool calls, because the limit of steps was reached. */
  isUnfinished: boolean;
  /** Errors of the file changes that did not work out. */
  failedWrites: Array<{ toolName: string; error: string }>;
  suspended: (SuspendedCall & { runId: string }) | null;
  /** Why a content filter has stopped the answer. */
  blockedBy: string | null;
  error: unknown;
}

function isSchemaError(error: unknown): boolean {
  return /validation|Expected .* received|JSON parsing failed/i.test(errorMessage(error));
}

async function settle<T>(value: Promise<T>): Promise<T | undefined> {
  return value.catch(() => undefined);
}

function readFailedWrites(results: Awaited<ModelStream['toolResults']>): Generation['failedWrites'] {
  return results.flatMap(({ payload: { toolName, result } }) => {
    if (toolName !== 'write_file' && toolName !== 'patch_file') return [];
    const failed = typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string';
    return failed ? [{ toolName, error: String(result.error) }] : [];
  });
}

/** Reads a stream to its end, and shows the text to the app on the way. */
async function readStream(threadId: string, stream: ModelStream): Promise<Generation> {
  let streamError: unknown;
  try {
    for await (const chunk of stream.textStream) appendThinking(threadId, chunk);
  } catch (error) {
    streamError = error;
  }

  const [text = '', object, toolResults = [], finishReason, suspendPayload] = await Promise.all([
    settle(stream.text),
    settle(stream.object),
    settle(stream.toolResults),
    settle(stream.finishReason),
    settle(stream.suspendPayload),
  ]);
  let error: unknown = stream.error ?? streamError;
  // The model answered, only not in the right shape. That can be repaired.
  if (error && text.trim() && isSchemaError(error)) error = undefined;
  else if (!error && finishReason === 'error') error = new Error('Generation failed');

  const isSuspended = finishReason === 'suspended' && suspendPayload;
  return {
    text: object ? JSON.stringify(object) : text,
    isValidated: Boolean(object),
    isUnfinished: finishReason === 'tool-calls',
    failedWrites: readFailedWrites(toolResults),
    suspended: isSuspended
      ? {
          // `stream.runId` can be the id of an inner run, which cannot be resumed.
          runId: suspendPayload.__workflow_meta?.runId ?? stream.runId,
          toolCallId: suspendPayload.toolCallId,
          toolName: suspendPayload.toolName,
          args: suspendPayload.args ?? {},
        }
      : null,
    blockedBy: stream.tripwire ? stream.tripwire.reason || 'Content policy violation' : null,
    error,
  };
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/**
 * Lets a model answer, and tries again when the connection fails. `start` gets
 * the number of the attempt. Never throws; look at `error`.
 */
export async function generate(
  threadId: string,
  signal: AbortSignal,
  start: (attempt: number) => Promise<ModelStream>,
): Promise<Generation> {
  for (let attempt = 0; ; attempt++) {
    let generation: Generation;
    try {
      generation = await readStream(threadId, await start(attempt));
    } catch (error) {
      generation = {
        text: '',
        isValidated: false,
        isUnfinished: false,
        failedWrites: [],
        suspended: null,
        blockedBy: null,
        error,
      };
    }
    // What an aborted request fails with looks like a broken connection.
    if (signal.aborted) return { ...generation, error: signal.reason };
    if (!generation.error || !isTransient(generation.error) || attempt === MAX_RETRIES) return generation;

    const delay = (isRateLimit(generation.error) ? 2500 : 1000) * 1.6 ** attempt + Math.random() * 400;
    log.warn(`The connection to the model failed (retry ${attempt + 1} of ${MAX_RETRIES})`, {
      threadId,
      error: errorMessage(generation.error),
      delayMs: Math.round(delay),
    });
    discardStep(threadId);
    await wait(delay, signal);
  }
}
