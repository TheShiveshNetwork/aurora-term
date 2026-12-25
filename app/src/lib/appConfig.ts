import type { ProviderName } from "@aurora/types";
import { useAIStore } from "../stores/useAIStore";
import { EDITOR_THEMES, type SettingsStore, useSettingsStore } from "../stores/useSettingsStore";
import { ai, type AppConfig, type KeybindingsConfig } from "./ipc";
import { KEYBINDING_IDS, type KeybindingOverrides } from "./keybindings";
import { PROVIDER_IDS } from "./providers";

/** The config is a file that the user can edit, so its values can be anything. */
function oneOf<T extends string>(options: readonly T[], value: string, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function keybindingOverrides(keybindings: KeybindingsConfig): KeybindingOverrides {
  if (keybindings.mode !== "vim") return keybindings.overrides;
  return {
    [KEYBINDING_IDS.commandPalette]: keybindings.open_palette,
    [KEYBINDING_IDS.toggleAiBar]: keybindings.open_ai_bar,
    [KEYBINDING_IDS.newTerminalTab]: keybindings.new_tab,
    [KEYBINDING_IDS.closeTab]: keybindings.close_tab,
    ...keybindings.overrides,
  };
}

/** Uses a config in this window. */
export function applyAppConfig(config: AppConfig) {
  const { terminal, appearance, editor, cloud, updates, keybindings } = config;
  const current = useSettingsStore.getState();
  useSettingsStore.setState({
    theme: oneOf<SettingsStore["theme"]>(["dark", "light"], terminal.theme, current.theme),
    fontSize: terminal.font_size,
    editorFontSize: editor.font_size,
    editorTheme: oneOf(EDITOR_THEMES, editor.theme, current.editorTheme),
    showStatusbar: appearance.show_statusbar,
    showMinimap: editor.show_minimap,
    wordWrap: editor.word_wrap,
    aiLiveSuggestions: editor.ai_live_suggestions,
    indentMarkers: editor.indent_markers,
    lspEnabled: editor.lsp_enabled,
    stickyScroll: editor.sticky_scroll,
    gitGuiMode: oneOf<SettingsStore["gitGuiMode"]>(["tab", "window"], editor.git_gui_mode, current.gitGuiMode),
    keybindingOverrides: keybindingOverrides(keybindings),
    cloudSynced: cloud.synced,
    updatesEnabled: updates.enabled,
    updateCheckHours: updates.check_interval_hours,
  });

  const store = useAIStore.getState();
  store.setActiveProvider(oneOf(PROVIDER_IDS, config.ai.active_provider, store.activeProvider));
  for (const name of PROVIDER_IDS) {
    const provider = config.ai[name];
    store.updateProviderConfig(name, {
      enabled: provider.enabled,
      fastModel: provider.fast_model,
      balancedModel: provider.balanced_model,
      powerfulModel: provider.powerful_model,
      selectedModel: provider.selected_model ?? "",
      baseUrl: provider.base_url ?? undefined,
    });
  }
  refreshApiKeyStatus().catch((error) => console.warn("Failed to look up the API keys:", error));
}

/** Resolves to the providers with a saved API key. */
export async function refreshApiKeyStatus(): Promise<ProviderName[]> {
  const status = await ai.getProviderStatus();
  for (const name of PROVIDER_IDS) {
    useAIStore.getState().updateProviderConfig(name, { hasApiKey: status[name] });
  }
  return PROVIDER_IDS.filter((name) => status[name]);
}
