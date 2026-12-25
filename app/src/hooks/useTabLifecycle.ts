import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";

/** Shows the view that belongs to the active tab, and closes the window with the last tab. */
export function useTabLifecycle() {
  const activeTabId = useSessionStore((state) => state.activeTabId);
  const activeType = useSessionStore((state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.type);
  const hasTabs = useSessionStore((state) => state.tabs.length > 0);
  const hadTabs = useRef(false);

  useEffect(() => {
    if (!activeTabId || !activeType) return;
    const shell = useAppShellStore.getState();
    if (activeType === "terminal") shell.setLastActiveTerminalId(activeTabId);
    else shell.setLastActiveFileId(activeTabId);
    shell.setViewMode(activeType === "terminal" ? "terminal" : "file");
  }, [activeTabId, activeType]);

  useEffect(() => {
    if (hasTabs) hadTabs.current = true;
    else if (hadTabs.current) getCurrentWindow().close().catch(console.error);
  }, [hasTabs]);
}
