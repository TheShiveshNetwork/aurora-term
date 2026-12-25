import { extractField } from './envelope';

type Phase = 'planning' | 'execution';

interface Thinking {
  phase: Phase;
  /** What the model has written in the current step. */
  live: string;
  planning: string[];
  conclusion: string[];
}

/** What the agent thinks, per thread. The app polls this while the agent works. */
const thinkingByThread = new Map<string, Thinking>();

// Not every model fills `planning`.
const PLANNING_FIELDS = ['planning', 'explanation', 'conclusion'];

function livePlanning(live: string): string[] {
  for (const field of PLANNING_FIELDS) {
    const values = extractField(live, field);
    if (values.length > 0) return values;
  }
  return [];
}

/** Forgets what was thought about the previous goal. */
export function forgetThinking(threadId: string) {
  thinkingByThread.delete(threadId);
}

export function beginStep(threadId: string, phase: Phase) {
  const thinking = thinkingByThread.get(threadId) ?? { phase, live: '', planning: [], conclusion: [] };
  thinking.phase = phase;
  thinking.live = '';
  thinkingByThread.set(threadId, thinking);
}

export function appendThinking(threadId: string, text: string) {
  const thinking = thinkingByThread.get(threadId);
  if (thinking) thinking.live += text;
}

/** Drops what an attempt has written that failed or that is made again. */
export function discardStep(threadId: string) {
  const thinking = thinkingByThread.get(threadId);
  if (thinking) thinking.live = '';
}

/** Keeps the thoughts of the current step. The steps between the first and the last one do not matter. */
export function finishStep(threadId: string, isLast: boolean) {
  const thinking = thinkingByThread.get(threadId);
  if (!thinking) return;
  if (thinking.phase === 'planning') thinking.planning.push(...livePlanning(thinking.live));
  if (isLast) thinking.conclusion.push(...extractField(thinking.live, 'conclusion'));
  thinking.live = '';
}

export function readThinking(threadId: string): { planning: string; conclusion: string } {
  const thinking = thinkingByThread.get(threadId);
  if (!thinking) return { planning: '', conclusion: '' };
  const { phase, live, planning, conclusion } = thinking;
  const isLast = /"status"\s*:\s*"completed"/.test(live);
  return {
    planning: [...planning, ...(phase === 'planning' ? livePlanning(live) : [])].join('\n\n'),
    conclusion: [...conclusion, ...(isLast ? extractField(live, 'conclusion') : [])].join('\n\n'),
  };
}
