const RUN_TIMEOUT_MS = 120_000;

interface Thread {
  /** Settles when the last run in the queue is over. It never rejects. */
  tail: Promise<unknown>;
  controllers: Set<AbortController>;
}

const threads = new Map<string, Thread>();

/**
 * Runs `work` after everything else on the same thread, because two runs at the
 * same time would mix up its history. The signal aborts when the user stops the
 * run, or when it takes too long.
 */
export async function runOnThread<T>(threadId: string, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const thread = threads.get(threadId) ?? { tail: Promise.resolve(), controllers: new Set() };
  threads.set(threadId, thread);
  const controller = new AbortController();
  thread.controllers.add(controller);

  const result = thread.tail.then(async () => {
    controller.signal.throwIfAborted();
    const timeout = setTimeout(
      () => controller.abort(new Error(`The AI provider did not finish within ${RUN_TIMEOUT_MS / 1000} seconds.`)),
      RUN_TIMEOUT_MS,
    );
    try {
      return await work(controller.signal);
    } finally {
      clearTimeout(timeout);
    }
  });
  thread.tail = result.catch(() => undefined);

  try {
    return await result;
  } finally {
    thread.controllers.delete(controller);
    if (thread.controllers.size === 0) threads.delete(threadId);
  }
}

/** Stops the runs of a thread, including those that still wait. Returns false when there were none. */
export function stopRuns(threadId: string): boolean {
  const controllers = threads.get(threadId)?.controllers;
  controllers?.forEach((controller) => controller.abort(new Error('The run was stopped.')));
  return controllers !== undefined;
}
