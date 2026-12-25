import type { AppConfig, UiStateChange } from "./ipc";

/** The settings as the user edits them, before they are saved. */
export interface DraftSettings extends UiStateChange {
  config: AppConfig;
}

/**
 * Leaves out what the app saves by itself, because it never waits for the user:
 * the state of the cloud sync, and the provider, which is saved when it is chosen.
 */
function toUserSettings({ config, ...uiState }: DraftSettings) {
  const { cloud: _cloud, ai, ...rest } = config;
  const { active_provider: _provider, ...aiSettings } = ai;
  return { ...uiState, ...rest, aiSettings };
}

export function hasUnsavedChanges(draft: DraftSettings, saved: DraftSettings): boolean {
  return JSON.stringify(toUserSettings(draft)) !== JSON.stringify(toUserSettings(saved));
}
