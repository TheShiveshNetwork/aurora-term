import { create } from "zustand";
import type { KeybindingOverrides } from "../lib/keybindings";

export const EDITOR_THEMES = [
  "one-dark",
  "atomone",
  "bespin",
  "dracula",
  "github",
  "material",
  "monokai",
  "nord",
  "okaidia",
  "solarized",
  "tokyo-night",
  "vscode",
  "xcode",
] as const;

export type EditorThemeName = (typeof EDITOR_THEMES)[number];

/** The part of the config that this window uses, see `lib/appConfig.ts`. */
export interface SettingsStore {
  theme: "dark" | "light";
  /** Of the terminal. */
  fontSize: number;
  editorFontSize: number;
  editorTheme: EditorThemeName;
  showStatusbar: boolean;
  showMinimap: boolean;
  wordWrap: boolean;
  aiLiveSuggestions: boolean;
  indentMarkers: boolean;
  lspEnabled: boolean;
  stickyScroll: boolean;
  gitGuiMode: "tab" | "window";
  keybindingOverrides: KeybindingOverrides;
  cloudSynced: boolean;
  updatesEnabled: boolean;
  updateCheckHours: number;
}

/** Holds the defaults of `crates/aurora-core/src/config.rs` until the config is there. */
export const useSettingsStore = create<SettingsStore>(() => ({
  theme: "dark",
  fontSize: 14,
  editorFontSize: 14,
  editorTheme: "github",
  showStatusbar: true,
  showMinimap: true,
  wordWrap: true,
  aiLiveSuggestions: true,
  indentMarkers: true,
  lspEnabled: true,
  stickyScroll: false,
  gitGuiMode: "tab",
  keybindingOverrides: {},
  cloudSynced: true,
  updatesEnabled: true,
  updateCheckHours: 24,
}));
