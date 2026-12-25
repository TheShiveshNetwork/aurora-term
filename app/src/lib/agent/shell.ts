import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { pty } from "../ipc";
import { getDefaultShellLaunch } from "../shell";
import { forgetShell, interruptCommand, runCommand, shellReady, waitForCommand } from "../terminal/commands";

/** How long the agent waits for a command before it goes on without the result. */
const COMMAND_TIMEOUT_MS = 30_000;
const SHOWN_CHARS = 200;

/** Shells without a tab, for agent sessions that do not belong to a terminal. */
const hiddenShells = new Map<string, Promise<unknown>>();

/** The block of the last command that the current run has started, for each session. */
const startedBlocks = new Map<string, string>();

interface AgentCommandResult {
  output: string;
  exitCode: number;
  /** The command, or the one before it, still runs. */
  unfinished?: boolean;
}

function isTerminal(sessionId: string): boolean {
  return useSessionStore.getState().tabs.some((tab) => tab.id === sessionId && tab.type === "terminal");
}

/** A program like vim or less has the terminal for itself, so commands would be typed into it. */
export function isTerminalOccupied(sessionId: string): boolean {
  return useSessionStore.getState().alternateBufferActive[sessionId] ?? false;
}

async function ensureShell(sessionId: string, cwd: string) {
  if (isTerminal(sessionId)) return;
  let started = hiddenShells.get(sessionId);
  if (!started) {
    const { shell, args, env } = getDefaultShellLaunch();
    started = pty.spawn(shell, args, env, cwd || undefined, sessionId);
    hiddenShells.set(sessionId, started);
    started.catch(() => hiddenShells.delete(sessionId));
  }
  await started;
}

/** Ends the hidden shell of a session, if it has one. */
export function endHiddenShell(sessionId: string) {
  startedBlocks.delete(sessionId);
  if (!hiddenShells.delete(sessionId)) return;
  pty.kill(sessionId).catch((error) => console.warn("Failed to end the hidden shell of the agent:", error));
  forgetShell(sessionId);
  useBlockStore.getState().forgetSession(sessionId);
}

/**
 * A command that still runs when the next task starts belongs to the user, so
 * stopping that task leaves it alone. In a hidden shell, only the agent can end it.
 */
export function releaseAgentCommand(sessionId: string) {
  if (isTerminal(sessionId)) startedBlocks.delete(sessionId);
}

/** Leaves the commands of the user alone, which can run in the same terminal. */
export function interruptAgentCommand(sessionId: string) {
  const started = startedBlocks.get(sessionId);
  if (started && useBlockStore.getState().runningBlockId[sessionId] === started) interruptCommand(sessionId);
}

/**
 * Runs a command in the terminal of the session, or in a hidden shell that
 * starts in `cwd`. Resolves to null when the run was stopped before.
 */
export async function runAgentCommand(
  sessionId: string,
  command: string,
  cwd: string,
  isCurrent: () => boolean,
): Promise<AgentCommandResult | null> {
  try {
    await ensureShell(sessionId, cwd);
  } catch (error) {
    console.warn("Failed to start a hidden shell for the agent:", error);
    return {
      exitCode: -1,
      output:
        "Shell commands are not available here. Do not retry them. " +
        "Use the read_file, write_file and patch_file tools instead.",
    };
  }

  const { runningBlockId, blocks } = useBlockStore.getState();
  const previousId = runningBlockId[sessionId];
  if (previousId) {
    const previous = await waitForCommand(sessionId, previousId, COMMAND_TIMEOUT_MS);
    if (previous.exitCode === undefined) {
      const previousCommand = blocks[sessionId]?.find((block) => block.id === previousId)?.command;
      return {
        exitCode: -1,
        unfinished: true,
        output:
          `This command was not started, because \`${previousCommand}\` still runs in this terminal. ` +
          `Its output so far:\n${shorten(previous.output)}`,
      };
    }
  }

  await shellReady(sessionId);
  // The user can have stopped the run during any of the waits above.
  if (!isCurrent()) return null;

  const blockId = crypto.randomUUID();
  startedBlocks.set(sessionId, blockId);
  await runCommand(sessionId, command, blockId);
  const { output, exitCode } = await waitForCommand(sessionId, blockId, COMMAND_TIMEOUT_MS);
  if (exitCode !== undefined) return { exitCode, output: shorten(output) };
  return {
    exitCode: 0,
    unfinished: true,
    output:
      `The command still runs after ${COMMAND_TIMEOUT_MS / 1000} seconds, so its result is not known yet. ` +
      `Its output so far:\n${shorten(output)}`,
  };
}

function shorten(output: string): string {
  if (output.length <= SHOWN_CHARS * 2 + 100) return output;
  return (
    `[Output truncated: ${output.length} characters total]\n\n` +
    `First ${SHOWN_CHARS} characters:\n${output.slice(0, SHOWN_CHARS)}\n\n` +
    `Last ${SHOWN_CHARS} characters:\n${output.slice(-SHOWN_CHARS)}`
  );
}
