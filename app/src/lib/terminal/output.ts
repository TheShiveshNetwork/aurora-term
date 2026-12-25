import { cleanPtyData } from "./cleanup";

const PROMPT_MARKER = "__AURORA_CWD__";
/** Fewer characters are more likely something that the user types. */
const MIN_MARKER_PREFIX = 3;
const MAX_HELD_CHARS = 2000;
const HOLD_MS = 250;
/** The output of a clear can arrive in parts, also after the new prompt. */
const CLEAR_WALK_MS = 250;

/**
 * Finds a prompt line that ends in a later chunk. Splitting there keeps the
 * marker complete, so that it can be removed before anyone sees it.
 */
export function splitUnfinishedPrompt(data: string): [complete: string, rest: string] {
  const lineStart = data.lastIndexOf("\n") + 1;
  const line = data.slice(lineStart);
  if (line.includes(PROMPT_MARKER)) return [data.slice(0, lineStart), line];
  for (let length = PROMPT_MARKER.length - 1; length >= MIN_MARKER_PREFIX; length--) {
    if (line.endsWith(PROMPT_MARKER.slice(0, length))) return [data.slice(0, -length), data.slice(-length)];
  }
  return [data, ""];
}

interface OutputWriterOptions {
  write: (data: string) => void;
  /** Programs that own the whole screen get their output unchanged. */
  isRaw: () => boolean;
}

/** Collects the output of a shell for each frame, and removes what the app added to the prompt. */
export function createOutputWriter({ write, isRaw }: OutputWriterOptions) {
  let pending = "";
  let frame = 0;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  let collapseClearWalk = false;

  const writeClean = (data: string) => {
    if (data.includes(PROMPT_MARKER) && collapseClearWalk) {
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => {
        collapseClearWalk = false;
      }, CLEAR_WALK_MS);
    }
    const clean = cleanPtyData(data, { collapseClearWalk });
    if (clean) write(clean);
  };

  const flush = () => {
    frame = 0;
    clearTimeout(holdTimer);
    const data = pending;
    pending = "";
    if (isRaw()) {
      write(data);
      return;
    }
    const [complete, rest] = splitUnfinishedPrompt(data);
    if (rest.length > MAX_HELD_CHARS) {
      writeClean(data);
      return;
    }
    if (complete) writeClean(complete);
    if (!rest) return;
    pending = rest;
    holdTimer = setTimeout(() => {
      pending = "";
      writeClean(rest);
    }, HOLD_MS);
  };

  return {
    push(chunk: string) {
      pending += chunk;
      // More output is coming, so the held part is handled with it.
      clearTimeout(holdTimer);
      frame ||= requestAnimationFrame(flush);
    },
    /** Call this when the screen was cleared, before the shell clears it too. */
    expectClear() {
      clearTimeout(clearTimer);
      collapseClearWalk = true;
    },
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(holdTimer);
      clearTimeout(clearTimer);
    },
  };
}
