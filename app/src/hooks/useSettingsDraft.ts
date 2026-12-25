import type { ProviderName } from "@aurora/types";
import { emit } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { errorMessage } from "../lib/errors";
import { type AppConfig, config, state, system } from "../lib/ipc";
import { notifyError } from "../lib/notify";
import { SETTINGS_ERROR_EVENT } from "../lib/settings";
import { type DraftSettings, hasUnsavedChanges } from "../lib/settingsDraft";
import { useTauriEvent } from "./useTauriEvent";

async function loadSettings(): Promise<DraftSettings> {
  const [appConfig, uiState] = await Promise.all([config.get(), state.get()]);
  return {
    config: appConfig,
    sidebarCollapsed: uiState.sidebar_collapsed,
    showAiBar: uiState.show_ai_bar,
    chatInputOpen: uiState.chat_input_open,
    fileChatInputOpen: uiState.file_chat_input_open,
    tabBarVisible: uiState.tab_bar_visible,
  };
}

/** The running agent uses the settings for its next message. If there is none, it gets them when it starts. */
async function updateAgent(appConfig: AppConfig) {
  try {
    await system.agentUpdateSettings(appConfig);
  } catch (error) {
    console.warn("Failed to give the settings to the agent:", error);
  }
}

async function applyUiState({ config: _config, ...uiState }: DraftSettings) {
  await state.updateSidebar(
    uiState.sidebarCollapsed,
    uiState.tabBarVisible,
    uiState.showAiBar,
    uiState.chatInputOpen,
    uiState.fileChatInputOpen,
  );
  await emit("ui_state_changed", uiState);
}

function reportFailure(error: unknown) {
  notifyError(error);
  void emit(SETTINGS_ERROR_EVENT, errorMessage(error));
}

interface SettingsState {
  draft: DraftSettings;
  saved: DraftSettings;
  /** What the windows use now. */
  applied: DraftSettings;
}

/** Loads the settings, and keeps what the user changes until they save it. */
export function useSettingsDraft() {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [busyWith, setBusyWith] = useState<"apply" | "save" | null>(null);

  useEffect(() => {
    loadSettings()
      .then((loaded) => setSettings({ draft: loaded, saved: loaded, applied: loaded }))
      .catch(notifyError);
  }, []);

  const updateDraft = (update: (draft: DraftSettings) => void) =>
    setSettings((current) => {
      if (!current) return null;
      const draft = structuredClone(current.draft);
      update(draft);
      return { ...current, draft };
    });

  useTauriEvent<AppConfig>("config_changed", (changed) => {
    if (settings && hasUnsavedChanges(settings.draft, settings.saved)) {
      // Take over what the app saves by itself, but keep the user's edits.
      updateDraft((draft) => {
        draft.config.cloud = changed.cloud;
        draft.config.ai.active_provider = changed.ai.active_provider;
      });
      return;
    }
    setSettings((current) => {
      if (!current) return null;
      const next = { ...current.draft, config: changed };
      return { draft: next, saved: next, applied: next };
    });
  });

  const run = async (name: "apply" | "save", action: (draft: DraftSettings) => Promise<void>) => {
    if (!settings) return;
    setBusyWith(name);
    try {
      await action(settings.draft);
    } catch (error) {
      reportFailure(error);
    }
    setBusyWith(null);
  };

  /** Uses the draft in all windows without saving it. */
  const apply = () =>
    run("apply", async (draft) => {
      await emit("config_changed", draft.config);
      await updateAgent(draft.config);
      await applyUiState(draft);
      setSettings((current) => current && { ...current, applied: draft });
    });

  const save = () =>
    run("save", async (draft) => {
      await config.saveGlobal({ ...draft.config, cloud: { ...draft.config.cloud, synced: false } });
      await updateAgent(draft.config);
      await applyUiState(draft);
      // A project can override settings, so they can differ from the draft.
      const saved = { ...draft, config: await config.get() };
      setSettings({ draft: saved, saved, applied: saved });
    });

  /** Saves the provider at once, but not the other changes of the draft. */
  const setActiveProvider = async (name: ProviderName) => {
    try {
      const saved = await config.get();
      const next = { ...saved, ai: { ...saved.ai, active_provider: name } };
      await config.saveGlobal(next);
      updateDraft((draft) => {
        draft.config.ai.active_provider = name;
      });
      await updateAgent(next);
    } catch (error) {
      reportFailure(error);
    }
  };

  return {
    draft: settings?.draft,
    isUnsaved: settings !== null && hasUnsavedChanges(settings.draft, settings.saved),
    isUnapplied: settings !== null && hasUnsavedChanges(settings.draft, settings.applied),
    busyWith,
    updateDraft,
    setActiveProvider,
    apply,
    save,
  };
}
