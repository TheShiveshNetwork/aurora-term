import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { pty } from "../ipc";
import { getDefaultShellLaunch } from "../shell";
import { forgetShell, interruptCommand, runCommand, waitForCommand } from "../terminal/commands";
import { workspaceDirectory } from "../workspace";

/** How long the agent waits for a command before it goes on without the result. */
const COMMAND_TIMEOUT_MS = 30_000;
const SHOWN_CHARS = 200;

/** Shells without a tab, for agent sessions that do not belong to a terminal. */
const hiddenShells = new Map<string, Promise<unknown>>();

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

async function ensureShell(sessionId: string) {
  if (isTerminal(sessionId)) return;
  let started = hiddenShells.get(sessionId);
  if (!started) {
    const { shell, args, env } = getDefaultShellLaunch();
    started = pty.spawn(shell, args, env, workspaceDirectory() || undefined, sessionId);
    hiddenShells.set(sessionId, started);
    started.catch(() => hiddenShells.delete(sessionId));
  }
  await started;
}

/** Ends the hidden shell of a session, if it has one. */
export function endHiddenShell(sessionId: string) {
  if (!hiddenShells.delete(sessionId)) return;
  pty.kill(sessionId).catch((error) => console.warn("Failed to end the hidden shell of the agent:", error));
  forgetShell(sessionId);
  useBlockStore.getState().forgetSession(sessionId);
}

export function interruptAgentCommand(sessionId: string) {
  if (useBlockStore.getState().runningBlockId[sessionId]) interruptCommand(sessionId);
}

/** Runs a command in the terminal of the session, or in a hidden shell. */
export async function runAgentCommand(sessionId: string, command: string): Promise<AgentCommandResult> {
  try {
    await ensureShell(sessionId);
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

  const { output, exitCode } = await waitForCommand(
    sessionId,
    await runCommand(sessionId, command),
    COMMAND_TIMEOUT_MS,
  );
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
