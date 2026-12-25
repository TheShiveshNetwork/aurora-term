import { memoryStorage } from '../agents/memory';
import { rootLogger } from '../logger';
import { errorMessage } from './errors';

const log = rootLogger.child({ module: 'suspended-runs' });

/** The run of a thread that waits for the app. Its snapshot can take megabytes. */
const suspendedRuns = new Map<string, string>();

export function rememberSuspendedRun(threadId: string, runId: string) {
  suspendedRuns.set(threadId, runId);
}

/** For a run that goes on, so its snapshot is not deleted by us. */
export function takeSuspendedRun(threadId: string) {
  suspendedRuns.delete(threadId);
}

/** Deletes the run that nobody will answer anymore. */
export async function dropSuspendedRun(threadId: string) {
  const runId = suspendedRuns.get(threadId);
  if (!runId) return;
  suspendedRuns.delete(threadId);
  try {
    const workflows = await memoryStorage.getStore('workflows');
    for (const workflowName of ['agentic-loop', 'executionWorkflow']) {
      await workflows?.deleteWorkflowRunById({ runId, workflowName });
    }
  } catch (error) {
    log.warn('Failed to delete a suspended run', { runId, error: errorMessage(error) });
  }
}
