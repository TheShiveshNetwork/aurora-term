export interface Prompt {
  cwd: string;
  exitCode: number;
}

const MARKER = "__AURORA_CWD__=";
// The digit has to be followed by something, because the rest of the number can
// be in the next chunk.
const PROMPT = /__AURORA_CWD__=([^\r\n]*?);EXIT_CODE=(\d+)(?=\D)/g;
const MAX_PENDING_CHARS = 4096;

/**
 * Finds the line that the shell prints before each prompt (see `lib/shell.ts`).
 * It can be split over several chunks of output.
 */
export function createPromptReader(): (chunk: string) => Prompt | null {
  let pending = "";

  return (chunk) => {
    const text = pending + chunk;
    let prompt: Prompt | null = null;
    let end = 0;
    for (const match of text.matchAll(PROMPT)) {
      prompt = { cwd: (match[1] ?? "").trim(), exitCode: Number(match[2]) };
      end = match.index + match[0].length;
    }

    const rest = text.slice(end);
    const started = rest.lastIndexOf(MARKER);
    pending = rest.slice(started === -1 ? -MARKER.length : started).slice(-MAX_PENDING_CHARS);
    return prompt;
  };
}
