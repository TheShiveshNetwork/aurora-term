import { create } from "zustand";

export type AppViewMode = "terminal" | "file" | "agent";

export type AppContextMenu = {
  x: number;
  y: number;
  selectedText?: string;
  source?: "terminal" | "input" | "file";
  filePath?: string;
} | null;

export type SideSection = "folders" | "open-tabs" | "outline" | "timeline" | "git";

interface AppShellStore {
  sidebarCollapsed: boolean;
  showAiBar: boolean;
  chatInputOpen: boolean;
  fileChatInputOpen: boolean;
  showMenuDropdown: boolean;
  tabBarVisible: boolean;
  viewMode: AppViewMode;
  contextMenu: AppContextMenu;
  /** Closing these tabs waits for an answer about their unsaved changes. */
  unsavedTabIds: string[];
  lastActiveTerminalId: string | null;
  lastActiveFileId: string | null;
  projectDir: string;
  projectDirLabel: string;
  cwd: string;
  cwdAbsolute: string;
  sessionCwds: Record<string, string>;
  shellHistory: string[];
  commandInputs: Record<string, string>;
  interactedSessions: Record<string, true>;
  bootstrapReady: boolean;
  sectionVisibility: Record<SideSection, boolean>;

  toggleSidebarCollapsed: () => void;
  setShowAiBar: (show: boolean) => void;
  setChatInputOpen: (open: boolean) => void;
  toggleChatInputOpen: () => void;
  toggleFileChatInputOpen: () => void;
  setShowMenuDropdown: (show: boolean) => void;
  toggleTabBarVisible: () => void;
  setViewMode: (mode: AppViewMode) => void;
  setContextMenu: (menu: AppContextMenu) => void;
  clearContextMenu: () => void;
  setUnsavedTabIds: (tabIds: string[]) => void;
  /** Drops what is kept for a session whose tab is closed. */
  forgetSession: (sessionId: string) => void;
  setLastActiveTerminalId: (tabId: string | null) => void;
  setLastActiveFileId: (tabId: string | null) => void;
  setProjectDir: (path: string) => void;
  setWorkspaceCwd: (cwdAbsolute: string) => void;
  setSessionCwd: (sessionId: string, cwd: string) => void;
  setShellHistory: (history: string[]) => void;
  setCommandInput: (sessionId: string, value: string) => void;
  appendCommandInput: (sessionId: string, value: string) => void;
  markSessionInteracted: (sessionId: string) => void;
  clearSessionInteracted: (sessionId: string) => void;
  setBootstrapReady: (ready: boolean) => void;
  toggleSection: (section: SideSection) => void;
}

function workspaceLabel(cwdAbsolute: string): string {
  const parts = cwdAbsolute.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? `~/${parts[parts.length - 1]}` : "~/workspace";
}

export const useAppShellStore = create<AppShellStore>((set) => ({
  sidebarCollapsed: false,
  showAiBar: false,
  chatInputOpen: true,
  fileChatInputOpen: true,
  showMenuDropdown: false,
  tabBarVisible: true,
  viewMode: "terminal",
  contextMenu: null,
  unsavedTabIds: [],
  lastActiveTerminalId: null,
  lastActiveFileId: null,
  projectDir: "",
  projectDirLabel: "",
  cwd: "~/workspace",
  cwdAbsolute: "",
  sessionCwds: {},
  shellHistory: [],
  commandInputs: {},
  interactedSessions: {},
  bootstrapReady: false,
  sectionVisibility: {
    folders: true,
    "open-tabs": true,
    outline: false,
    timeline: false,
    git: false,
  },

  toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setShowAiBar: (show) => set({ showAiBar: show }),
  setChatInputOpen: (chatInputOpen) => set({ chatInputOpen }),
  toggleChatInputOpen: () => set((state) => ({ chatInputOpen: !state.chatInputOpen })),
  toggleFileChatInputOpen: () => set((state) => ({ fileChatInputOpen: !state.fileChatInputOpen })),
  setShowMenuDropdown: (show) => set({ showMenuDropdown: show }),
  toggleTabBarVisible: () => set((state) => ({ tabBarVisible: !state.tabBarVisible })),
  setViewMode: (mode) => set({ viewMode: mode }),
  setContextMenu: (contextMenu) => set({ contextMenu }),
  clearContextMenu: () => set({ contextMenu: null }),
  setUnsavedTabIds: (unsavedTabIds) => set({ unsavedTabIds }),
  forgetSession: (sessionId) =>
    set((state) => {
      const { [sessionId]: _cwd, ...sessionCwds } = state.sessionCwds;
      const { [sessionId]: _input, ...commandInputs } = state.commandInputs;
      const { [sessionId]: _interacted, ...interactedSessions } = state.interactedSessions;
      return { sessionCwds, commandInputs, interactedSessions };
    }),
  setLastActiveTerminalId: (lastActiveTerminalId) => set({ lastActiveTerminalId }),
  setLastActiveFileId: (lastActiveFileId) => set({ lastActiveFileId }),
  setProjectDir: (path) => set({
    projectDir: path,
    projectDirLabel: path ? workspaceLabel(path) : "",
  }),
  setWorkspaceCwd: (cwdAbsolute) =>
    set({ cwdAbsolute, cwd: workspaceLabel(cwdAbsolute) }),
  setSessionCwd: (sessionId, cwd) =>
    set((state) => ({
      sessionCwds: {
        ...state.sessionCwds,
        [sessionId]: cwd,
      },
    })),
  setShellHistory: (shellHistory) => set({ shellHistory }),
  setCommandInput: (sessionId, value) =>
    set((state) => ({
      commandInputs: {
        ...state.commandInputs,
        [sessionId]: value,
      },
    })),
  appendCommandInput: (sessionId, value) =>
    set((state) => ({
      commandInputs: {
        ...state.commandInputs,
        [sessionId]: (state.commandInputs[sessionId] || "") + value,
      },
    })),
  markSessionInteracted: (sessionId) =>
    set((state) => ({
      interactedSessions: {
        ...state.interactedSessions,
        [sessionId]: true,
      },
    })),
  clearSessionInteracted: (sessionId) =>
    set((state) => {
      const copy = { ...state.interactedSessions };
      delete copy[sessionId];
      return { interactedSessions: copy };
    }),
  setBootstrapReady: (bootstrapReady) => set({ bootstrapReady }),
  toggleSection: (section) =>
    set((state) => ({
      sectionVisibility: {
        ...state.sectionVisibility,
        [section]: !state.sectionVisibility[section],
      },
    })),
}));