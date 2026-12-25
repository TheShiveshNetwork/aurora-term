import { z } from 'zod';

/**
 * The shape in which every tool-calling agent answers. The instructions below
 * describe the same fields to the model, so keep the two together.
 */
export const envelopeSchema = z.object({
  status: z
    .enum(['executing', 'completed', 'error'])
    .describe('executing = run a command next; completed = final answer; error = failed'),
  command: z.string().optional().describe('The shell command to execute. Required when status is "executing".'),
  explanation: z
    .string()
    .optional()
    .describe('Brief reason for running this command. Used when status is "executing".'),
  planning: z.string().optional().describe('One sentence on how you are approaching the task.'),
  conclusion: z.string().optional().describe('Short transitional reflection that closes the task.'),
  message: z
    .string()
    .optional()
    .describe('User-facing answer in Markdown. Required when status is "completed" or "error".'),
});

export type Envelope = z.infer<typeof envelopeSchema>;

export const ENVELOPE_INSTRUCTIONS = `RESPONSE CONTRACT:
Your reply is returned as a structured object with these fields:
- status: "executing" | "completed" | "error"
- command: the shell command to execute (status="executing" only)
- explanation: brief why for the command (status="executing")
- planning: one sentence on your approach
- conclusion: short transitional reflection (status="completed"/"error")
- message: the user-facing answer in Markdown (status="completed"/"error")

Field rules per status:
- executing  → include command + explanation (+ planning)
- completed  → include message (+ planning + conclusion)
- error      → include message (+ planning + conclusion)

Do not wrap the reply in code fences or add prose outside the object.`;

/** The end of the JSON object that starts at `start`, or -1 if it is not complete. */
function findObjectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const character = text[index];
    if (inString) {
      if (character === '\\') index++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === '{') depth++;
    else if (character === '}' && --depth === 0) return index + 1;
  }
  return -1;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function toEnvelope(value: unknown): Envelope | null {
  if (typeof value !== 'object' || value === null || !('status' in value)) return null;
  const fields: Record<string, unknown> = { ...value };
  if (typeof fields.status !== 'string') return null;
  if (typeof fields.message === 'object' && fields.message !== null) fields.message = JSON.stringify(fields.message);
  // Models invent words like "success" or "done".
  if (!envelopeSchema.shape.status.safeParse(fields.status).success) fields.status = 'completed';
  for (const name of Object.keys(fields)) if (fields[name] === null) delete fields[name];
  const parsed = envelopeSchema.safeParse(fields);
  return parsed.success ? parsed.data : null;
}

/** More objects than an answer has, so that a broken one does not take forever. */
const MAX_OBJECTS = 1000;

/** Finds the last complete envelope in what a model wrote, which can have prose or a code fence around it. */
export function findEnvelope(text: string): Envelope | null {
  let found: Envelope | null = null;
  let start = text.indexOf('{');
  for (let count = 0; start !== -1 && count < MAX_OBJECTS; count++) {
    const end = findObjectEnd(text, start);
    let next = start + 1;
    if (end !== -1) {
      try {
        const envelope = toEnvelope(JSON.parse(text.slice(start, end)));
        if (envelope) {
          found = envelope;
          next = end;
        }
      } catch {
        // Not JSON; an envelope can still start further on.
      }
    }
    start = text.indexOf('{', next);
  }
  return found;
}

/** An envelope that can be acted on: it has an answer, or a command to run. */
export function isUsableEnvelope(envelope: Envelope | null): envelope is Envelope {
  return envelope !== null && (isText(envelope.message) || isText(envelope.command));
}

/** The values of a string field in JSON that is incomplete or malformed, as it is while a model streams it. */
export function extractField(text: string, field: string): string[] {
  const pattern = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, 'gs');
  return Array.from(text.matchAll(pattern), ([, value = '']) => unescape(value).trim()).filter(Boolean);
}

function unescape(value: string): string {
  try {
    // Line breaks inside of the string are what makes most of this JSON malformed.
    const parsed: unknown = JSON.parse(`"${value.replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t')}"`);
    return typeof parsed === 'string' ? parsed : value;
  } catch {
    return value;
  }
}

/** Turns whatever a model answered into an envelope. */
export function readEnvelope(text: string): Envelope {
  const envelope = findEnvelope(text);
  if (isUsableEnvelope(envelope)) return envelope;

  const last = (field: string) => extractField(text, field).at(-1);
  const recovered = toEnvelope({
    status: last('status') ?? 'completed',
    command: last('command'),
    explanation: last('explanation'),
    planning: last('planning'),
    conclusion: last('conclusion'),
    message: last('message'),
  });
  if (isUsableEnvelope(recovered)) return recovered;

  const answer = text.trim();
  if (!answer) return { status: 'error', message: 'The agent returned an empty response. Please try again.' };
  // JSON that is not an envelope can also be a part of a real answer.
  if (!/^(```\w*\s*)?\{/.test(answer)) return { status: 'completed', message: answer };
  return envelope ?? {
    status: 'error',
    message: 'The answer of the agent could not be read. This is usually temporary, so please try again.',
  };
}
