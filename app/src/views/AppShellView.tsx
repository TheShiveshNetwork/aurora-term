import type { MouseEvent } from "react";
import { AppContextMenu } from "../components/layout/AppContextMenu";
import { AppHeader } from "../components/layout/AppHeader";
import { CommandInputBar } from "../components/layout/CommandInputBar";
import { RightPanel } from "../components/layout/RightPanel";
import { SaveChangesModal } from "../components/layout/SaveChangesModal";
import { StatusBar } from "../components/layout/StatusBar";
import { Sidebar } from "../components/sidebar/Sidebar";
import { TabBar } from "../components/tabs/TabBar";
import { useAgentSessionPersistence } from "../hooks/useAgentSessionPersistence";
import { useAppBootstrap } from "../hooks/useAppBootstrap";
import { useGitRoot } from "../hooks/useGitRoot";
import { useKeybindings } from "../hooks/useKeybindings";
import { useOpenFiles } from "../hooks/useOpenFiles";
import { usePersistUIState } from "../hooks/usePersistUIState";
import { usePtyEvents } from "../hooks/usePtyEvents";
import { useTabLifecycle } from "../hooks/useTabLifecycle";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { useUpdateChecks } from "../hooks/useUpdateChecks";
import { useWindowClamp } from "../hooks/useWindowClamp";
import { type NewTab, OPEN_TAB_EVENT, showTab } from "../lib/gitWindow";
import { notifyError } from "../lib/notify";
import { closeAllPopups } from "../lib/popups";
import { SETTINGS_ERROR_EVENT } from "../lib/settings";
import { acceptsInput } from "../lib/terminal/screen";
import { useWorkspaceDirectory } from "../lib/workspace";
import { useAgentStore } from "../stores/useAgentStore";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";
import { useSettingsStore } from "../stores/useSettingsStore";
import { AgentView } from "./AgentView";
import { NewWindowView } from "./NewWindowView";
import { TabView } from "./TabView";

export default function AppShellView() {
  usePtyEvents();
  useAppBootstrap();
  usePersistUIState();
  useTabLifecycle();
  useOpenFiles();
  useAgentSessionPersistence();
  useKeybindings();
  useWindowClamp();
  useUpdateChecks();
  useTauriEvent<string>(SETTINGS_ERROR_EVENT, notifyError);
  useTauriEvent<NewTab>(OPEN_TAB_EVENT, showTab);

  const isReady = useAppShellStore((state) => state.bootstrapReady);
  const hasTabs = useSessionStore((state) => state.tabs.length > 0);
  const showStatusbar = useSettingsStore((state) => state.showStatusbar);
  const root = useWorkspaceDirectory();
  const gitRoot = useGitRoot(root);

  if (!isReady) return <div className="h-screen w-screen bg-[#0A0D14]" />;

  return (
    <div
      className="bg-background text-on-surface font-body-base overflow-hidden h-screen flex flex-col select-none"
      onContextMenu={(event) => event.preventDefault()}
      onClick={closeAllPopups}
    >
      <AppHeader root={root} gitRoot={gitRoot} hasTabs={hasTabs} />
      {hasTabs ? <Workspace root={root} gitRoot={gitRoot} /> : <NewWindowView />}
      {showStatusbar && <StatusBar root={root} hasTabs={hasTabs} />}
      <SaveChangesModal />
      <AppContextMenu />
    </div>
  );
}

function Workspace({ root, gitRoot }: { root: string; gitRoot: string | null }) {
  const tabs = useSessionStore((state) => state.tabs);
  const activeTabId = useSessionStore((state) => state.activeTabId);
  const isAlternate = useSessionStore((state) => state.alternateBufferActive[state.activeTabId ?? ""] ?? false);
  const { sidebarCollapsed, tabBarVisible, viewMode, showAiBar, chatInputOpen, fileChatInputOpen } = useAppShellStore();
  const agentSessionId = useAgentStore((state) => state.activeAgentSessionId);

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const isTerminal = activeTab?.type === "terminal";
  const isAgentView = viewMode === "agent";
  const isInputOpen = isTerminal ? chatInputOpen : activeTab?.type === "file" && fileChatInputOpen;

  const focusInput = (event: MouseEvent) => {
    if (!activeTab || !isTerminal || acceptsInput(activeTab.id)) return;
    // A click into the output can be the start of a selection.
    if ((event.target as Element).closest(".xterm")) return;
    window.dispatchEvent(new CustomEvent("aurora-focus-terminal-input", { detail: { sessionId: activeTab.id } }));
  };

  return (
    <div className="flex flex-1 overflow-hidden">
      <Sidebar
        collapsed={sidebarCollapsed}
        root={root}
        gitRoot={gitRoot}
        activeFilePath={activeTab?.type === "file" || activeTab?.type === "diff" ? activeTab.filePath : undefined}
      />

      <main className="flex-1 flex flex-col min-w-0 bg-surface-container-low overflow-hidden relative">
        {/* Both views stay mounted, because a terminal loses its output otherwise. */}
        <div className={`flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden ${isAgentView ? "invisible" : ""}`}>
          {tabBarVisible && <TabBar showsTerminals={viewMode === "terminal"} />}
          <div
            className={`flex-1 min-h-0 w-full overflow-hidden ${isTerminal && !isAlternate ? "px-3 pt-3" : ""}`}
            onMouseDown={focusInput}
          >
            <div className="h-full w-full relative overflow-hidden">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <div key={tab.id} className={`absolute inset-0 ${isActive ? "z-10" : "invisible"}`}>
                    <TabView tab={tab} isActive={isActive} gitDirectory={gitRoot ?? root} />
                  </div>
                );
              })}
            </div>
          </div>
          {activeTab && isInputOpen && <CommandInputBar key={activeTab.id} tab={activeTab} />}
        </div>

        <div className={`absolute inset-0 overflow-hidden ${isAgentView ? "z-20" : "invisible"}`}>
          <AgentView />
        </div>
      </main>

      {showAiBar && (isAgentView || activeTabId) && (
        <RightPanel
          viewMode={viewMode}
          sessionId={isAgentView ? agentSessionId : activeTabId}
          onClose={() => useAppShellStore.getState().setShowAiBar(false)}
        />
      )}
    </div>
  );
}
