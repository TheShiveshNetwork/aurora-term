import { forgetShell, markShellReady, readPrompt } from "../lib/terminal/commands";
import { cleanPtyData, stripAnsi } from "../lib/terminal/cleanup";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useBlockStore } from "../stores/useBlockStore";
import { useSessionStore } from "../stores/useSessionStore";
import { useTauriEvent } from "./useTauriEvent";

/**
 * Follows the output of all shells of this window. That includes the hidden
 * ones of the agent, and terminals that are not on screen.
 */
export function usePtyEvents() {
  useTauriEvent<{ session_id: string; data: string }>("pty_data", ({ session_id: sessionId, data }) => {
    const blocks = useBlockStore.getState();
    const blockId = blocks.runningBlockId[sessionId];
    if (blockId) blocks.appendBlockOutput(blockId, stripAnsi(cleanPtyData(data)));

    const prompt = readPrompt(sessionId, data);
    const { alternateBufferActive, updateTab, tabs } = useSessionStore.getState();
    // A shell inside of a program like tmux inherits the prompt.
    if (prompt && !alternateBufferActive[sessionId]) {
      markShellReady(sessionId);
      blocks.finishBlock(sessionId, prompt.exitCode === 0 ? "success" : "error", prompt.exitCode);
      if (prompt.cwd) useAppShellStore.getState().setSessionCwd(sessionId, prompt.cwd);
      if (tabs.find((tab) => tab.id === sessionId)?.streaming) updateTab(sessionId, { streaming: false });
    }

    window.dispatchEvent(new CustomEvent(`pty-session-data:${sessionId}`, { detail: data }));
  });

  useTauriEvent<{ session_id: string; exit_code: number }>(
    "pty_exit",
    ({ session_id: sessionId, exit_code: exitCode }) => {
      forgetShell(sessionId);
      useBlockStore.getState().finishBlock(sessionId, exitCode === 0 ? "success" : "error", exitCode);
      useSessionStore.getState().setSessionBusy(sessionId, false);
      window.dispatchEvent(new CustomEvent(`pty-session-exit:${sessionId}`, { detail: exitCode }));
    },
  );

  // Rust watches the processes of the shell, so this is right for the whole time
  // that a program runs.
  useTauriEvent<{ session_id: string; busy: boolean }>("pty_busy", ({ session_id, busy }) =>
    useSessionStore.getState().setSessionBusy(session_id, busy),
  );
}
