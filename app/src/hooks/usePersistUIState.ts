import { useEffect } from "react";
import { state } from "../lib/ipc";
import { isMainWindow } from "../lib/windows";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";

const SAVE_DELAY_MS = 1000;

/** Each part of the UI state with the command that saves it. */
function saves(): Record<string, { value: unknown; save: () => Promise<void> }> {
  const shell = useAppShellStore.getState();
  const { tabs, activeTabId } = useSessionStore.getState();

  const { sidebarCollapsed, tabBarVisible, showAiBar, chatInputOpen, fileChatInputOpen } = shell;
  const { sectionVisibility, projectDir, cwdAbsolute } = shell;
  const pinned = tabs.filter((tab) => tab.pinned).map((tab) => tab.id);
  const openTabs = tabs.map((tab) => ({
    id: tab.id,
    tab_type: tab.type,
    title: tab.name,
    cwd: tab.cwd ?? "",
    pinned: tab.pinned ?? false,
    file_path: tab.filePath ?? null,
    shell: tab.shell ?? null,
  }));

  return {
    layout: {
      value: [sidebarCollapsed, tabBarVisible, showAiBar, chatInputOpen, fileChatInputOpen],
      save: () => state.updateSidebar(sidebarCollapsed, tabBarVisible, showAiBar, chatInputOpen, fileChatInputOpen),
    },
    sections: { value: sectionVisibility, save: () => state.updateSectionVisibility(sectionVisibility) },
    pinned: { value: pinned, save: () => state.updatePinnedTabs(pinned) },
    tabs: { value: [openTabs, activeTabId], save: () => state.updateTabs(openTabs, activeTabId) },
    ...(projectDir && { project: { value: projectDir, save: () => state.setProjectDir(projectDir) } }),
    ...(cwdAbsolute && { workspace: { value: cwdAbsolute, save: () => state.setWorkspaceCwd(cwdAbsolute) } }),
  };
}

/** Saves what is open and how the window looks, shortly after it changed. */
export function usePersistUIState() {
  const isReady = useAppShellStore((shell) => shell.bootstrapReady);

  useEffect(() => {
    if (!isReady || !isMainWindow()) return;
    const saved = new Map<string, string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      for (const [key, { value, save }] of Object.entries(saves())) {
        const serialized = JSON.stringify(value);
        if (saved.get(key) === serialized) continue;
        saved.set(key, serialized);
        save().catch((error) => {
          saved.delete(key);
          console.warn(`Failed to save the UI state (${key}):`, error);
        });
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY_MS);
    };

    const stopFollowingShell = useAppShellStore.subscribe(schedule);
    const stopFollowingTabs = useSessionStore.subscribe(schedule);
    window.addEventListener("beforeunload", flush);
    return () => {
      stopFollowingShell();
      stopFollowingTabs();
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [isReady]);
}
