import { create } from "zustand";
import { v4 as uuidv4 } from "uuid";
import { errorMessage, errorTitle } from "../lib/errors";
import { notifyNative } from "../lib/osNotify";

const AUTO_DISMISS_MS = 5000;
const TITLES = { error: "Error", info: "Information" };

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: "error" | "info";
}

interface NotificationStore {
  notifications: NotificationItem[];
  /** An error stays until the user closes it. */
  addNotification: (message: unknown, type: NotificationItem["type"]) => void;
  removeNotification: (id: string) => void;
}

export const useNotificationStore = create<NotificationStore>((set, get) => ({
  notifications: [],

  addNotification: (message, type) => {
    const id = uuidv4();
    const title = errorTitle(message) ?? TITLES[type];
    const text = errorMessage(message);
    set(({ notifications }) => ({ notifications: [...notifications, { id, title, message: text, type }] }));
    void notifyNative({ title, body: text });
    if (type === "info") setTimeout(() => get().removeNotification(id), AUTO_DISMISS_MS);
  },

  removeNotification: (id) =>
    set(({ notifications }) => ({
      notifications: notifications.filter((notification) => notification.id !== id),
    })),
}));
