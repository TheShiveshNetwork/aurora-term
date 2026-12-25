import { useEffect, useRef } from "react";
import type { SavedTab, Tab, UiState } from "@aurora/types";
import { applyAppConfig, refreshApiKeyStatus } from "../lib/appConfig";
import { config, state, system, type UiStateChange } from "../lib/ipc";
import { syncProviderModelDefaults } from "../lib/modelDefaults";
import { setAvailableCommands } from "../lib/nlClassifier";
import { notifyError } from "../lib/notify";
import { openTerminal } from "../lib/tabs";
import { isMainWindow } from "../lib/windows";
import { useAgentStatusStore } from "../stores/useAgentStatusStore";
import { type SideSection, useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";
import { useConfigChanges } from "./useAppConfig";
import { useTauriEvent } from "./useTauriEvent";

const LOAD_TIMEOUT_MS = 8000;

/** The app has to start even when a command hangs. */
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("The settings could not be loaded in time.")), LOAD_TIMEOUT_MS);
    promise.then(resolve, reject).finally(() => clearTimeout(timeout));
  });
}

/** Terminals are gone after a restart, and diffs are not saved with their content. */
function restoreTab(saved: SavedTab): Tab | null {
  const type = saved.tab_type;
  if (type !== "file" && type !== "git" && type !== "merge") return null;
  return {
    id: saved.id,
    name: saved.title,
    type,
    cwd: saved.cwd || undefined,
    filePath: saved.file_path ?? undefined,
    pinned: saved.pinned,
    created_at: Date.now(),
  };
}

function restoreLayout(ui: UiState) {
  const sections = Object.keys(useAppShellStore.getState().sectionVisibility) as SideSection[];
  useAppShellStore.setState(({ sectionVisibility }) => ({
    sidebarCollapsed: ui.sidebar_collapsed,
    tabBarVisible: ui.tab_bar_visible,
    showAiBar: ui.show_ai_bar,
    chatInputOpen: ui.chat_input_open,
    fileChatInputOpen: ui.file_chat_input_open,
    sectionVisibility: {
      ...sectionVisibility,
      ...Object.fromEntries(
        sections.filter((id) => id in ui.section_visibility).map((id) => [id, ui.section_visibility[id]]),
      ),
    },
  }));
}

/** Without a folder from before, the window shows how to open one. */
async function restoreProject(ui: UiState, restoreTabs: boolean) {
  const shell = useAppShellStore.getState();
  if (ui.last_project_dir) shell.setProjectDir(ui.last_project_dir);
  if (ui.last_workspace_cwd) shell.setWorkspaceCwd(ui.last_workspace_cwd);

  const tabs = restoreTabs ? ui.open_tabs.map(restoreTab).filter((tab) => tab !== null) : [];
  const [first] = tabs;
  if (first) {
    const active = tabs.find((tab) => tab.id === ui.active_tab_id) ?? first;
    useSessionStore.setState({ tabs, activeTabId: active.id });
  } else if (ui.last_workspace_cwd) {
    await openTerminal(ui.last_workspace_cwd);
  }
}

/** Opens the panel that explains how to connect a provider. */
async function showProviderSetup() {
  const providers = await refreshApiKeyStatus();
  if (providers.every((name) => name === "ollama")) useAppShellStore.getState().setShowAiBar(true);
}

async function start() {
  try {
    const [appConfig, ui] = await withTimeout(Promise.all([config.get(), state.get()]));
    applyAppConfig(appConfig);
    void syncProviderModelDefaults();
    restoreLayout(ui);
    if (isMainWindow()) {
      showProviderSetup().catch((error) => console.warn("Failed to look up the API keys:", error));
      await restoreProject(ui, appConfig.terminal.restore_tabs);
    }
  } catch (error) {
    notifyError(error);
  }
  useAppShellStore.getState().setBootstrapReady(true);
}

/** Loads the settings and what was open before. */
export function useAppBootstrap() {
  useConfigChanges();
  const hasStarted = useRef(false);
  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    void start();
    // Both only improve the command bar.
    system
      .readShellHistory()
      .then((history) => useAppShellStore.getState().setShellHistory(history))
      .catch((error) => console.warn("Failed to read the shell history:", error));
    system
      .getAvailableCommands()
      .then(setAvailableCommands)
      .catch((error) => console.warn("Failed to list the commands:", error));
  }, []);

  useTauriEvent<UiStateChange>("ui_state_changed", (change) => useAppShellStore.setState(change));

  useTauriEvent<void>("agent_crashed", () => useAgentStatusStore.getState().setAgentRunning(false));
}
