import { useEffect, useMemo } from "react";
import type { Block, Tab } from "@aurora/types";
import { sendPrompt, type AttachedFile } from "../lib/agent/prompt";
import { stopRun } from "../lib/agent/run";
import { system, pty } from "../lib/ipc";
import { classifyInput } from "../lib/nlClassifier";
import { notifyError } from "../lib/notify";
import { parentDirectory, pathsEqual } from "../lib/paths";
import { isWindowsPlatform, quoteArgument } from "../lib/shell";
import { runCommand } from "../lib/terminal/commands";
import { mergeHistory } from "../lib/terminal/history";
import { useWorkspaceDirectory } from "../lib/workspace";
import { isRunActive, useAgentStore } from "../stores/useAgentStore";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useBlockStore } from "../stores/useBlockStore";
import { useSessionStore } from "../stores/useSessionStore";

const NO_BLOCKS: Block[] = [];
const MAX_TAB_NAME = 30;
/** The input is enabled again shortly after the command ends. */
const FOCUS_DELAY_MS = 50;

/** With these the user says that the text is for the agent. */
const AGENT_PREFIX = /^(?:\?|\/ai)\s+/;

function nameTabAfterCommand(sessionId: string, command: string) {
  const { tabs, updateTab } = useSessionStore.getState();
  if (tabs.find((tab) => tab.id === sessionId)?.manuallyRenamed) return;
  const name = command.length > MAX_TAB_NAME ? `${command.slice(0, MAX_TAB_NAME - 3)}...` : command;
  updateTab(sessionId, { name, streaming: true });
}

/** Copies the files to where the command runs, and adds their names to it. */
async function withFiles(command: string, files: AttachedFile[], cwd: string): Promise<string> {
  const elsewhere = files.filter((file) => !pathsEqual(parentDirectory(file.path), cwd));
  await Promise.all(elsewhere.map((file) => system.copyPath(file.path, cwd, false)));
  const names = files.map((file) => quoteArgument(file.name, isWindowsPlatform()));
  return [command, ...names].filter(Boolean).join(" ");
}

/** The state of the input below a terminal or a file, and what happens with its text. */
export function useCommandBar(tab: Tab) {
  const isTerminal = tab.type === "terminal";
  const value = useAppShellStore((state) => state.commandInputs[tab.id] ?? "");
  const shellHistory = useAppShellStore((state) => state.shellHistory);
  const sessionCwd = useAppShellStore((state) => state.sessionCwds[tab.id]);
  const workspace = useWorkspaceDirectory();
  const blocks = useBlockStore((state) => state.blocks[tab.id] ?? NO_BLOCKS);
  const hasRunningBlock = useBlockStore((state) => Boolean(state.runningBlockId[tab.id]));
  const isBusy = useSessionStore((state) => state.sessionBusy[tab.id] ?? false);
  const agentStatus = useAgentStore((state) => state.sessions[tab.id]?.status);

  const cwd = sessionCwd || workspace;
  const isCommandRunning = isTerminal && (hasRunningBlock || isBusy);
  const isAgentRunning = agentStatus !== undefined && isRunActive(agentStatus);
  const history = useMemo(() => mergeHistory(blocks, shellHistory), [blocks, shellHistory]);

  useEffect(() => {
    if (!isTerminal || isCommandRunning) return;
    const timer = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("aurora-focus-terminal-input", { detail: { sessionId: tab.id } }));
    }, FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tab.id, isTerminal, isCommandRunning]);

  const setValue = (text: string) => useAppShellStore.getState().setCommandInput(tab.id, text);

  const isForAgent = (text: string) =>
    !isTerminal ||
    // The shell would only read it after the command that runs.
    isCommandRunning ||
    AGENT_PREFIX.test(text) ||
    /^\/(?:skills|mcp|btw|file)\b/i.test(text) ||
    classifyInput(text, isWindowsPlatform() ? "powershell" : "bash") === "natural-language";

  /**
   * `toAgent` is set when the user chose the agent, and not just pressed Enter.
   * Resolves to false when that failed.
   */
  const submit = async (files: AttachedFile[], toAgent: boolean): Promise<boolean> => {
    const text = value.trim();
    try {
      if (!text && files.length === 0) {
        if (isTerminal && !toAgent) await pty.write(tab.id, "\r");
        return true;
      }

      setValue("");
      if (toAgent || isForAgent(text)) {
        useAppShellStore.getState().setShowAiBar(true);
        await sendPrompt(text.replace(AGENT_PREFIX, ""), files, {
          sessionId: tab.id,
          createSession: () => tab.id,
          agentType: isTerminal ? "terminal" : "developer",
          cwd,
        });
        return true;
      }
      const command = await withFiles(text, files, cwd);
      nameTabAfterCommand(tab.id, command);
      await runCommand(tab.id, command);
      return true;
    } catch (error) {
      notifyError(error);
      // The user can have typed something else since.
      if (!useAppShellStore.getState().commandInputs[tab.id]) setValue(text);
      return false;
    }
  };

  return {
    value,
    setValue,
    history,
    cwd,
    isCommandRunning,
    isAgentRunning,
    submit,
    stopAgent: () => stopRun(tab.id),
  };
}
