import { chatAgent } from '../agents/chat-agent';
import { resolveModel } from '../agents/models';

const MAX_TITLE_LENGTH = 60;
const MAX_TITLE_WORDS = 6;
const MIN_TITLE_WORDS = 3;
const MAX_GOAL_CHARS = 1500;
const TIMEOUT_MS = 20_000;

const SYSTEM_PROMPT = [
  'You name software engineering sessions.',
  `Reply with a single short sentence of ${MIN_TITLE_WORDS} to ${MAX_TITLE_WORDS} words that names the WORK, not the request.`,
  'Use title case. No trailing punctuation, no quotes, no markdown, no explanation, no preamble.',
  'Good: "Fix auth token refresh", "Migrate billing to Stripe".',
  'Bad: "User asked for help with authentication", "Sure! Here is a title:".',
].join(' ');

const PREAMBLE =
  /^(?:sure|certainly|of course|okay|ok|here(?:'s| is)|title|session)\b[^:\n]*:\s*/i;

/** Strips decoration the model adds despite the instructions. */
export function cleanTitle(raw: string): string | null {
  let text = raw.trim();
  const fenced = text.match(/```[a-zA-Z]*\n?([\s\S]*?)```/);
  if (fenced?.[1]) text = fenced[1].trim();
  text = text
    .replace(/^["'`*\s]+/, '')
    .replace(/["'`*.\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Models often prefix the answer with an acknowledgement; keep only what
  // follows the first colon.
  text = text.replace(PREAMBLE, '').replace(/^["'`*\s]+/, '').trim();
  if (!text) return null;

  const words = text.split(' ').slice(0, MAX_TITLE_WORDS).join(' ');
  const clipped = words.length > MAX_TITLE_LENGTH ? words.slice(0, MAX_TITLE_LENGTH).trim() : words;
  if (clipped.length < 2) return null;

  return clipped
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Turns the first goal of a session into a short title. The chat agent has no
 * tools and gets no thread, so this cannot disturb the session.
 */
export async function generateSessionTitle(goal: string, model?: string): Promise<string | null> {
  const { text } = await chatAgent.generate(
    `${SYSTEM_PROMPT}\n\nSession goal:\n${goal.slice(0, MAX_GOAL_CHARS)}\n\nTitle:`,
    {
      modelSettings: { temperature: 0.2 },
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      ...(model && { model: await resolveModel('balanced', model) }),
    },
  );
  return cleanTitle(text);
}
