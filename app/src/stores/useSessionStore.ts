import { create } from "zustand";
import type { Tab } from "@aurora/types";

interface SessionStore {
  tabs: Tab[];
  activeTabId: string | null;
  alternateBufferActive: Record<string, boolean>; // keyed by sessionId
  sessionBusy: Record<string, boolean>; // keyed by sessionId: a foreground command is running in the shell
  addTab: (tab: Tab) => void;
  removeTab: (id: string) => void;
  setActiveTabId: (id: string) => void;
  updateTab: (id: string, partial: Partial<Tab>) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  setAlternateBufferActive: (id: string, active: boolean) => void;
  setSessionBusy: (id: string, busy: boolean) => void;
  setTabs: (tabs: Tab[]) => void;
}

export const useSessionStore = create<SessionStore>((set) => ({
  tabs: [],
  activeTabId: null,
  alternateBufferActive: {},
  sessionBusy: {},
  setTabs: (tabs) => set({ tabs }),
  addTab: (tab) =>
    set((state) => ({
      tabs: [...state.tabs, tab],
      activeTabId: state.activeTabId || tab.id,
    })),
  removeTab: (id) =>
    set((state) => {
      const filteredTabs = state.tabs.filter((t) => t.id !== id);
      let newActiveTabId = state.activeTabId;
      if (state.activeTabId === id) {
        newActiveTabId = filteredTabs.length > 0 ? filteredTabs[filteredTabs.length - 1].id : null;
      }
      const { [id]: _alternate, ...alternateBufferActive } = state.alternateBufferActive;
      const { [id]: _busy, ...sessionBusy } = state.sessionBusy;
      return {
        tabs: filteredTabs,
        activeTabId: newActiveTabId,
        alternateBufferActive,
        sessionBusy,
      };
    }),
  setActiveTabId: (id) => set({ activeTabId: id }),
  updateTab: (id, partial) =>
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === id ? { ...t, ...partial } : t)),
    })),
  reorderTabs: (fromIndex, toIndex) =>
    set((state) => {
      const tabs = [...state.tabs];
      const [moved] = tabs.splice(fromIndex, 1);
      tabs.splice(toIndex, 0, moved);
      return { tabs };
    }),
  setAlternateBufferActive: (id, active) =>
    set((state) => ({
      alternateBufferActive: {
        ...state.alternateBufferActive,
        [id]: active,
      },
    })),
  setSessionBusy: (id, busy) =>
    set((state) => {
      if (state.sessionBusy[id] === busy) return state;
      return {
        sessionBusy: {
          ...state.sessionBusy,
          [id]: busy,
        },
      };
    }),
}));
