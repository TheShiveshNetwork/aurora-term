import { useNotificationStore } from "../stores/useNotificationStore";

export const notifyError = (error: unknown) =>
  useNotificationStore.getState().addNotification(error, "error");

export const notifyInfo = (message: string) =>
  useNotificationStore.getState().addNotification(message, "info");
