import type { Tab } from "@aurora/types";
import { v4 as uuidv4 } from "uuid";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useBlockStore } from "../stores/useBlockStore";
import { useSessionStore } from "../stores/useSessionStore";
import { forgetAgentSession } from "./agent/run";
import { pty } from "./ipc";
import { notifyError } from "./notify";
import { baseName, pathsEqual } from "./paths";
import { closeAllPopups } from "./popups";
import { changeDirectoryCommand, getDefaultShellLaunch, isWindowsPlatform } from "./shell";
import { forgetShell, runCommand } from "./terminal/commands";
import { writeTextFile } from "./textFile";
import { workspaceDirectory } from "./workspace";

export interface OpenFileOptions {
  lineNumber?: number;
  matchStart?: number;
  matchEnd?: number;
}

/** Shows a tab, also when the agent view is in front of it. */
export function activateTab(id: string) {
  const { tabs, setActiveTabId } = useSessionStore.getState();
  const tab = tabs.find((candidate) => candidate.id === id);
  if (!tab) return;
  setActiveTabId(id);
  useAppShellStore.getState().setViewMode(tab.type === "terminal" ? "terminal" : "file");
}

function show(tab: Tab) {
  useSessionStore.getState().addTab(tab);
  activateTab(tab.id);
}

function nextTerminalName(tabs: Tab[]): string {
  const numbers = tabs.map((tab) => Number(/^Terminal\s+(\d+)$/i.exec(tab.name)?.[1] ?? 0));
  return `Terminal ${Math.max(0, ...numbers) + 1}`;
}

/** Resolves to the id of the new session, or to nothing when the shell did not start. */
export async function openTerminal(cwd = workspaceDirectory()): Promise<string | undefined> {
  const { shell, args, env } = getDefaultShellLaunch();
  try {
    const id = await pty.spawn(shell, args, env, cwd || undefined);
    const name = nextTerminalName(useSessionStore.getState().tabs);
    if (cwd) useAppShellStore.getState().setSessionCwd(id, cwd);
    show({ id, name, type: "terminal", shell, cwd: cwd || "~", created_at: Date.now() });
    return id;
  } catch (error) {
    notifyError(error);
  }
}

/** Goes to a folder in the last used terminal, or in a new one while that is busy. */
export async function openInTerminal(directory: string) {
  const { tabs, activeTabId, sessionBusy } = useSessionStore.getState();
  const { lastActiveTerminalId } = useAppShellStore.getState();
  const terminals = tabs.filter((tab) => tab.type === "terminal");
  const terminal =
    terminals.find((tab) => tab.id === activeTabId) ?? terminals.find((tab) => tab.id === lastActiveTerminalId);

  if (!terminal || sessionBusy[terminal.id]) {
    await openTerminal(directory);
    return;
  }
  activateTab(terminal.id);
  await runCommand(terminal.id, changeDirectoryCommand(directory, isWindowsPlatform())).catch(notifyError);
}

/** Shows a tab without a file, from where the user can open one. */
export function openWorkspaceTab() {
  show({
    id: uuidv4(),
    name: "Workspace",
    type: "file",
    cwd: workspaceDirectory(),
    created_at: Date.now(),
    everChanged: false,
  });
}

export function openFile(filePath: string, options: OpenFileOptions = {}) {
  const { tabs, updateTab } = useSessionStore.getState();
  const position = {
    scrollToLine: options.lineNumber,
    scrollToMatchStart: options.matchStart,
    scrollToMatchEnd: options.matchEnd,
  };
  const file = {
    ...position,
    name: baseName(filePath),
    filePath,
    cwd: workspaceDirectory(),
    everChanged: false,
  };

  const open = tabs.find((tab) => tab.type === "file" && tab.filePath && pathsEqual(tab.filePath, filePath));
  // A file that was only looked at makes room for the next one.
  const reusable = tabs.find((tab) => tab.type === "file" && tab.everChanged === false && !tab.pinned);

  if (open) {
    updateTab(open.id, position);
    activateTab(open.id);
  } else if (reusable) {
    updateTab(reusable.id, {
      ...file,
      dirty: false,
      missing: false,
      fileContent: undefined,
      savedContent: undefined,
      lineEnding: undefined,
      selection: null,
      manuallyRenamed: false,
    });
    activateTab(reusable.id);
  } else {
    show({ ...file, id: uuidv4(), type: "file", created_at: Date.now() });
  }
}

function closeNow(tab: Tab) {
  if (tab.type === "terminal") {
    // The shell can have ended by itself.
    pty.kill(tab.id).catch((error) => console.warn(`Failed to end the shell of ${tab.name}:`, error));
    forgetShell(tab.id);
  }
  useSessionStore.getState().removeTab(tab.id);
  useAppShellStore.getState().forgetSession(tab.id);
  useBlockStore.getState().forgetSession(tab.id);
  forgetAgentSession(tab.id);
}

/** Closes the tabs, and asks first about each file with unsaved changes. */
export function closeTabs(ids: string[]) {
  const tabs = useSessionStore.getState().tabs.filter((tab) => ids.includes(tab.id));
  const unsaved = tabs.filter((tab) => tab.type === "file" && tab.dirty);
  if (unsaved.length > 0) {
    closeAllPopups();
    useAppShellStore.getState().setUnsavedTabIds(unsaved.map((tab) => tab.id));
  }
  tabs.filter((tab) => !unsaved.includes(tab)).forEach(closeNow);
}

/** Closes a tab without a question and without its unsaved changes. */
export function discardTab(id: string) {
  const tab = useSessionStore.getState().tabs.find((candidate) => candidate.id === id);
  if (tab) closeNow(tab);
}

/** Writes the text of a tab to its file. */
export async function saveTab(id: string) {
  const find = () => useSessionStore.getState().tabs.find((tab) => tab.id === id);
  const tab = find();
  if (!tab?.filePath || tab.fileContent === undefined) return;
  const { filePath, fileContent, lineEnding = "\n" } = tab;

  await writeTextFile(filePath, { content: fileContent, lineEnding });
  // The user can go on typing while the file is written.
  useSessionStore.getState().updateTab(id, {
    savedContent: fileContent,
    dirty: find()?.fileContent !== fileContent,
    missing: false,
  });
}
