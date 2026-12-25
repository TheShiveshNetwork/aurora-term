import { useEffect } from "react";
import { applyAppConfig } from "../lib/appConfig";
import { config, type AppConfig } from "../lib/ipc";
import { notifyError } from "../lib/notify";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useTauriEvent } from "./useTauriEvent";

/** Follows settings that are changed in any window. */
export function useConfigChanges() {
  const theme = useSettingsStore((state) => state.theme);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useTauriEvent<AppConfig>("config_changed", applyAppConfig);
}

/** Loads the settings and follows them. The main view loads them with its bootstrap. */
export function useAppConfig() {
  useConfigChanges();
  useEffect(() => {
    config.get().then(applyAppConfig).catch(notifyError);
  }, []);
}
