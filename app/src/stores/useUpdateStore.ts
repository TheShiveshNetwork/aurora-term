import { openUrl } from "@tauri-apps/plugin-opener";
import { create } from "zustand";
import { type UpdateInfo, update } from "../lib/ipc";
import { notifyError } from "../lib/notify";

const HOUR_MS = 60 * 60 * 1000;

interface UpdateStore {
  info: UpdateInfo | null;
  checking: boolean;
  installing: boolean;
  /** Checks now and then every few hours, until the returned function is called. */
  start: (intervalHours: number) => () => void;
  refresh: () => Promise<void>;
  dismiss: () => Promise<void>;
  /** Runs the installer, or opens the release page when that fails. */
  install: () => Promise<void>;
  openRelease: () => void;
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  info: null,
  checking: false,
  installing: false,

  start: (intervalHours) => {
    void get().refresh();
    const timer = setInterval(() => void get().refresh(), Math.max(1, intervalHours) * HOUR_MS);
    return () => clearInterval(timer);
  },

  refresh: async () => {
    if (get().checking) return;
    set({ checking: true });
    try {
      set({ info: await update.check() });
    } catch (error) {
      // Being offline is normal, and the next check can still succeed.
      console.warn("Failed to check for updates:", error);
    }
    set({ checking: false });
  },

  dismiss: async () => {
    const { info } = get();
    if (!info?.available) return;
    try {
      await update.dismiss(info.latest_version);
      set({ info: { ...info, available: false, dismissed: true } });
    } catch (error) {
      notifyError(error);
    }
  },

  install: async () => {
    set({ installing: true });
    try {
      await update.install();
    } catch (error) {
      notifyError(error);
      get().openRelease();
    }
    set({ installing: false });
  },

  openRelease: () => {
    const url = get().info?.url;
    if (url) openUrl(url).catch(notifyError);
  },
}));
