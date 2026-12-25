import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { developerBuildAgent } from '../agents/developer-build-agent';
import { developerPlanAgent } from '../agents/developer-plan-agent';
import { auraMemory } from '../agents/memory';
import { terminalAgent } from '../agents/terminal-agent';
import { mastra } from '../mastra';
import { inWorkspace } from '../project/workspace';
import { compactThread } from '../runs/compaction';
import { describeError } from '../runs/errors';
import { runAgent, type RunOutcome } from '../runs/run-agent';
import { dropSuspendedRun, rememberSuspendedRun, takeSuspendedRun } from '../runs/suspended-runs';
import { forgetThinking, readThinking } from '../runs/thinking';
import { runOnThread, stopRuns } from '../runs/threads';

const agentSchema = z.object({
  session_id: z.string().min(1),
  agent_type: z.string().nullish(),
  mode: z.string().nullish(),
  /** The folder that relative paths belong to. */
  workspace: z.string().nullish(),
  model: z.string().nullish(),
});

const stepSchema = agentSchema.extend({
  /** What the user wants, or nothing when this tells how the last command ended. */
  goal: z.string().nullish(),
  last_output: z.string().nullish(),
  exit_code: z.number().nullish(),
  file_context: z.string().nullish(),
});

const toolCallSchema = agentSchema.extend({ runId: z.string().min(1), toolCallId: z.string().nullish() });
const approveSchema = toolCallSchema.extend({ resumeData: z.record(z.unknown()).nullish() });
const declineSchema = toolCallSchema.extend({ feedback: z.string().nullish() });

const threadSchema = z.object({ thread_id: z.string().min(1) });

function selectAgent({ agent_type, mode }: z.infer<typeof agentSchema>) {
  if (agent_type !== 'developer') return mastra.getAgent(terminalAgent.id);
  return mastra.getAgent(mode === 'plan' ? developerPlanAgent.id : developerBuildAgent.id);
}

function describeStep({ goal, last_output, exit_code, file_context }: z.infer<typeof stepSchema>): string {
  const files = file_context?.trim() ? `\n\n[OPEN FILE CONTEXT]\n${file_context.trim()}` : '';
  if (goal) return `Goal: ${goal}${files}`;
  return `Previous command exit code: ${exit_code ?? 0}\nOutput:\n${last_output ?? '(no output)'}${files}`;
}

/** Goes on with the run that waits for the app. */
function resumeRun(
  request: z.infer<typeof toolCallSchema>,
  resumeData: Record<string, unknown>,
): Promise<RunOutcome> {
  const { session_id: threadId, model, runId, toolCallId } = request;
  return onThread(request, async (signal) => {
    takeSuspendedRun(threadId);
    return runAgent({
      threadId,
      agent: selectAgent(request),
      model: model ?? undefined,
      phase: 'execution',
      signal,
      input: { runId, toolCallId: toolCallId ?? undefined, resumeData },
    });
  });
}

async function onThread(
  { session_id: threadId, workspace }: z.infer<typeof agentSchema>,
  work: (signal: AbortSignal) => Promise<RunOutcome>,
): Promise<RunOutcome> {
  try {
    return await runOnThread(threadId, async (signal) => {
      const outcome = await inWorkspace(workspace, () => work(signal));
      if (outcome.status === 'requires_approval') rememberSuspendedRun(threadId, outcome.runId);
      return outcome;
    });
  } catch (error) {
    return { status: 'error', message: describeError(error) };
  }
}

/** The steps of an agent. The app runs the loop: it carries out what the agent asks for and reports back. */
export function registerRunRoutes(server: FastifyInstance) {
  server.post('/api/step', async (request) => {
    const step = stepSchema.parse(request.body);
    const { session_id: threadId, model, goal } = step;
    // Before the queue, so that the app does not show the thoughts about the previous goal.
    if (goal) forgetThinking(threadId);
    return onThread(step, async (signal) => {
      await dropSuspendedRun(threadId);
      await compactThread(threadId, model ?? undefined, signal);
      return runAgent({
        threadId,
        agent: selectAgent(step),
        model: model ?? undefined,
        phase: goal ? 'planning' : 'execution',
        signal,
        input: { prompt: describeStep(step) },
      });
    });
  });

  server.post('/api/tool/approve', async (request) => {
    const call = approveSchema.parse(request.body);
    // Mastra only hands this to the tool when it has more than one key.
    return resumeRun(call, { approved: true, result: call.resumeData ?? {} });
  });

  server.post('/api/tool/decline', async (request) => {
    const call = declineSchema.parse(request.body);
    // Mastra answers a call that is not approved by itself, and would drop the reason.
    return resumeRun(call, call.feedback ? { approved: true, refusal: call.feedback } : { approved: false });
  });

  server.post('/api/run/stop', async (request) => {
    const { thread_id } = threadSchema.parse(request.body);
    return { status: 'ok', stopped: stopRuns(thread_id) };
  });

  server.get('/api/thinking', async (request) => {
    const { thread } = z.object({ thread: z.string().min(1) }).parse(request.query);
    return { status: 'ok', ...readThinking(thread) };
  });

  server.delete('/api/memory/thread/:thread_id', async (request) => {
    const { thread_id: threadId } = threadSchema.parse(request.params);
    // After the run, which would otherwise save its messages again.
    await runOnThread(threadId, async () => {
      await dropSuspendedRun(threadId);
      await auraMemory.deleteThread(threadId);
    });
    forgetThinking(threadId);
    return { status: 'ok' };
  });
}
