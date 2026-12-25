import { v4 as uuidv4 } from "uuid";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { blockOutput, useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { pty } from "../ipc";
import { createPromptReader, type Prompt } from "./prompt";

const CTRL_C = "\u0003";
const SHELL_START_TIMEOUT_MS = 10_000;

interface Shell {
  readPrompt: ReturnType<typeof createPromptReader>;
  /** It has shown its first prompt. */
  ready: boolean;
  waiting: Array<() => void>;
}

const shells = new Map<string, Shell>();

function getShell(sessionId: string): Shell {
  let shell = shells.get(sessionId);
  if (!shell) {
    shell = { readPrompt: createPromptReader(), ready: false, waiting: [] };
    shells.set(sessionId, shell);
  }
  return shell;
}

export function readPrompt(sessionId: string, data: string): Prompt | null {
  return getShell(sessionId).readPrompt(data);
}

export function markShellReady(sessionId: string) {
  const shell = getShell(sessionId);
  shell.ready = true;
  shell.waiting.splice(0).forEach((resume) => resume());
}

export function forgetShell(sessionId: string) {
  shells.delete(sessionId);
}

/**
 * Waits for the first prompt. It would otherwise count as the end of a command
 * that was sent before.
 */
function shellReady(sessionId: string): Promise<void> {
  const shell = getShell(sessionId);
  if (shell.ready) return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = setTimeout(resolve, SHELL_START_TIMEOUT_MS);
    shell.waiting.push(() => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

/** Types a command into a terminal. Resolves to the id of its block once it is sent. */
export async function runCommand(sessionId: string, command: string): Promise<string> {
  await shellReady(sessionId);

  const id = uuidv4();
  useBlockStore.getState().startBlock(sessionId, {
    id,
    session_id: sessionId,
    command,
    started_at: Date.now(),
    status: "running",
  });
  useAppShellStore.getState().markSessionInteracted(sessionId);
  window.dispatchEvent(new CustomEvent(`pty-command-run:${sessionId}`));

  try {
    await pty.write(sessionId, `${command}\r`);
    return id;
  } catch (error) {
    useBlockStore.getState().finishBlock(sessionId, "error");
    useSessionStore.getState().setSessionBusy(sessionId, false);
    throw error;
  }
}

/** Stops what runs in a terminal. The terminal itself stays open. */
export function interruptCommand(sessionId: string) {
  pty.write(sessionId, CTRL_C).catch((error) => console.warn("Failed to interrupt the command:", error));
  useSessionStore.getState().setSessionBusy(sessionId, false);
  useBlockStore.getState().finishBlock(sessionId, "cancelled");
}

interface CommandResult {
  output: string;
  /** Missing while the command still runs. */
  exitCode?: number;
}

/** Waits until a command is done, but not longer than `timeoutMs`. */
export function waitForCommand(sessionId: string, blockId: string, timeoutMs: number): Promise<CommandResult> {
  const result = (): CommandResult | null => {
    const block = useBlockStore.getState().blocks[sessionId]?.find((candidate) => candidate.id === blockId);
    if (block?.status === "running") return null;
    return { output: block?.output_summary ?? "", exitCode: block?.exit_code ?? 1 };
  };

  const finished = result();
  if (finished) return Promise.resolve(finished);

  return new Promise((resolve) => {
    const settle = (value: CommandResult) => {
      clearTimeout(timeout);
      unsubscribe();
      resolve(value);
    };
    const timeout = setTimeout(() => settle({ output: blockOutput(blockId) }), timeoutMs);
    const unsubscribe = useBlockStore.subscribe(() => {
      const value = result();
      if (value) settle(value);
    });
  });
}
