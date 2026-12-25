import type { Tab } from "@aurora/types";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { openGitViewWindow, showTab } from "./gitWindow";
import { system } from "./ipc";
import { notifyError } from "./notify";
import { activateTab, openFile, openTerminal, openWorkspaceTab } from "./tabs";

/** Lets the user choose the folder that this window works in. */
export async function chooseFolder() {
  try {
    const path = await system.selectFolder();
    if (!path) return;
    const shell = useAppShellStore.getState();
    shell.setProjectDir(path);
    shell.setWorkspaceCwd(path);
    if (useSessionStore.getState().tabs.length === 0) await openTerminal(path);
  } catch (error) {
    notifyError(error);
  }
}

export async function chooseFile() {
  try {
    const path = await system.selectFile();
    if (path) openFile(path);
  } catch (error) {
    notifyError(error);
  }
}

function lastActiveTab(type: Tab["type"], lastActiveId: string | null): Tab | undefined {
  const candidates = useSessionStore.getState().tabs.filter((tab) => tab.type === type);
  return candidates.find((tab) => tab.id === lastActiveId) ?? candidates[0];
}

export async function showTerminalView() {
  const tab = lastActiveTab("terminal", useAppShellStore.getState().lastActiveTerminalId);
  if (tab) activateTab(tab.id);
  else await openTerminal();
}

export function showFileView() {
  const tab = lastActiveTab("file", useAppShellStore.getState().lastActiveFileId);
  if (tab) activateTab(tab.id);
  else openWorkspaceTab();
}

/** Shows git where the user wants to have it: in a tab or in its own window. */
export function showGitView(root: string) {
  if (useSettingsStore.getState().gitGuiMode === "window") {
    openGitViewWindow(root).catch(notifyError);
    return;
  }
  showTab({ type: "git", name: "Git", cwd: root });
}

/** Goes to the next tab, or back with -1. */
export function cycleTab(step: 1 | -1) {
  const { tabs, activeTabId } = useSessionStore.getState();
  const index = tabs.findIndex((tab) => tab.id === activeTabId);
  const next = tabs[(index + step + tabs.length) % tabs.length];
  if (index !== -1 && next) activateTab(next.id);
}
