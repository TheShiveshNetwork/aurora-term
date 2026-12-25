import { emitTo } from "@tauri-apps/api/event";
import { focusWindow, openChildWindow } from "./windows";

export type SettingsSection = "general" | "agent" | "user" | "about";

export interface SettingsTarget {
  section: SettingsSection;
  sub: string;
  /** The id of the setting to scroll to. */
  element?: string;
}

export const SHOW_SETTING_EVENT = "show-setting";
/** Tells the main windows, where the user works, that settings could not be saved. */
export const SETTINGS_ERROR_EVENT = "aurora:settings-error";

const LABEL = "settings";

export async function openSettingsWindow(target?: SettingsTarget) {
  if (await focusWindow(LABEL)) {
    if (target) await emitTo(LABEL, SHOW_SETTING_EVENT, target);
    return;
  }

  const query = new URLSearchParams({ settings: "true" });
  if (target) {
    query.set("section", target.section);
    query.set("sub", target.sub);
    if (target.element) query.set("element", target.element);
  }
  await openChildWindow(LABEL, {
    title: "Settings - Aurora",
    url: `/?${query}`,
    width: 720,
    height: 520,
    minWidth: 670,
    minHeight: 400,
  });
}
