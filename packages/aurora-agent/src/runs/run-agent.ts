import type { Agent } from '@mastra/core/agent';
import { resolveModel } from '../agents/models';
import { supportsWorkingMemory } from '../agents/working-memory-policy';
import { RESOURCE_ID } from '../agents/memory';
import { rootLogger } from '../logger';
import { withWorkingDirectory } from '../tools/shell';
import {
  ENVELOPE_INSTRUCTIONS,
  envelopeSchema,
  findEnvelope,
  isUsableEnvelope,
  readEnvelope,
  type Envelope,
} from './envelope';
import { describeError, errorMessage } from './errors';
import { generate, type Generation } from './generate';
import { beginStep, discardStep, finishStep } from './thinking';

const log = rootLogger.child({ module: 'run' });

const MAX_REPAIRS = 4;

const CONTINUE_PROMPT =
  'The connection was interrupted after your last tool call. Continue with the task from where you left off. ' +
  'Do not repeat a change without checking first whether it was already made.';

/** What the app does next. Field names are the contract with `StepResponse` in the `aurora-sidecar` crate. */
export type RunOutcome =
  | Envelope
  | {
      status: 'requires_approval';
      runId: string;
      toolCallId: string;
      toolName: string;
      args: Record<string, unknown>;
    };

interface AgentRun {
  threadId: string;
  agent: Agent;
  /** Replaces the model that the settings choose for the agent. */
  model?: string;
  phase: 'planning' | 'execution';
  signal: AbortSignal;
  /** A new prompt, or the answer of the app to the tool call that waits. */
  input: { prompt: string } | { runId: string; toolCallId?: string; resumeData: Record<string, unknown> };
}

function repairPrompt(answer: string): string {
  return (
    'Your previous reply was REJECTED because it did not match the required response schema. ' +
    'Reply with ONLY the JSON object and nothing else - no prose, no markdown code fences.\n\n' +
    `Your previous (invalid) output was:\n${answer.slice(0, 2000)}\n\n` +
    `${ENVELOPE_INSTRUCTIONS}\n\nRe-issue your reply as the JSON object now.`
  );
}

function needsRepair({ error, suspended, blockedBy, isUnfinished, text }: Generation): boolean {
  if (error || suspended || blockedBy || isUnfinished) return false;
  return !isUsableEnvelope(findEnvelope(text));
}

async function generateAnswer({ threadId, agent, model, signal, input }: AgentRun): Promise<Generation> {
  const modelId = model ?? (await agent.getModel()).modelId;
  const options = {
    memory: {
      thread: threadId,
      resource: RESOURCE_ID,
      ...(!supportsWorkingMemory(modelId) && { options: { workingMemory: { enabled: false } } }),
    },
    // Every call goes through the app, which asks the user or approves it.
    requireToolApproval: true,
    maxSteps: 25,
    abortSignal: signal,
    // `generate` tries again, and stops when the user does.
    modelSettings: { maxRetries: 0 },
    structuredOutput: {
      schema: envelopeSchema,
      instructions: ENVELOPE_INSTRUCTIONS,
      // With the JSON mode of the provider, several models do not call tools anymore.
      jsonPromptInjection: true,
    },
    ...(model && { model: await resolveModel('balanced', model) }),
  };

  let generation = await generate(threadId, signal, (attempt) => {
    if ('prompt' in input) return agent.stream(input.prompt, options);
    // The tool has run in the first attempt already, and a run can be resumed only once.
    if (attempt > 0) return agent.stream(CONTINUE_PROMPT, options);
    return agent.resumeStream(input.resumeData, { ...options, runId: input.runId, toolCallId: input.toolCallId });
  });

  for (let repair = 1; repair <= MAX_REPAIRS && needsRepair(generation); repair++) {
    log.warn(`The answer has the wrong format (repair ${repair} of ${MAX_REPAIRS})`, { threadId });
    discardStep(threadId);
    const { text, failedWrites } = generation;
    const repaired = await generate(threadId, signal, () => agent.stream(repairPrompt(text), options));
    // An answer in the wrong format is better than none.
    if (repaired.error && !signal.aborted) break;
    generation = { ...repaired, failedWrites: [...failedWrites, ...repaired.failedWrites] };
  }
  return generation;
}

function describeOutcome(generation: Generation): RunOutcome {
  const { error, blockedBy, suspended, failedWrites, text } = generation;
  if (error) return { status: 'error', message: describeError(error) };
  if (blockedBy) {
    return { status: 'error', message: `Generation was blocked: ${blockedBy}. Please adjust your request.` };
  }
  if (suspended) {
    const { runId, toolCallId, toolName, args } = suspended;
    return { status: 'requires_approval', runId, toolCallId, toolName, args: withWorkingDirectory(args) };
  }

  const envelope = readEnvelope(text);
  if (envelope.status !== 'completed' || failedWrites.length === 0) return envelope;
  const failures = failedWrites.map(({ toolName, error }) => `- \`${toolName}\`: ${error}`).join('\n');
  return { ...envelope, message: `${envelope.message ?? ''}\n\n**File operation failed:**\n${failures}` };
}

/** Lets an agent work until it is done, or until it needs the app. */
export async function runAgent(run: AgentRun): Promise<RunOutcome> {
  const { threadId, phase } = run;
  const startedAt = Date.now();
  beginStep(threadId, phase);
  const generation = await generateAnswer(run);
  const outcome = describeOutcome(generation);

  if (outcome.status === 'error') discardStep(threadId);
  else finishStep(threadId, outcome.status === 'completed');

  log.info('The agent has answered', {
    threadId,
    status: outcome.status,
    toolName: generation.suspended?.toolName,
    durationMs: Date.now() - startedAt,
    ...(generation.error !== undefined && { error: errorMessage(generation.error) }),
  });
  return outcome;
}
