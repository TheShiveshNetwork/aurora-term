import { useEffect } from "react";
import { type EditorCommand, runEditorCommand } from "../lib/editorCommands";
import {
  DEFAULT_KEYBINDINGS,
  getEffectiveKeybinding,
  type KeybindingId,
  pressedKeybinding,
} from "../lib/keybindings";
import { chooseFile, chooseFolder, cycleTab } from "../lib/navigation";
import { notifyError } from "../lib/notify";
import { runFile } from "../lib/runFile";
import { openSettingsWindow } from "../lib/settings";
import { closeTabs, openTerminal, saveTab } from "../lib/tabs";
import { openNewWindow } from "../lib/windows";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";
import { useSettingsStore } from "../stores/useSettingsStore";

const EDITOR_COMMANDS: Partial<Record<KeybindingId, EditorCommand>> = {
  find: "find",
  "find-next": "find-next",
  "find-prev": "find-previous",
  "find-references": "find-references",
  "format-doc": "format",
  "go-to-definition": "go-to-definition",
  "peek-definition": "peek-definition",
  "rename-symbol": "rename-symbol",
  "select-matches": "change-all-occurrences",
  "code-action": "code-action",
  "organize-imports": "organize-imports",
  "zoom-in": "zoom-in",
  "zoom-out": "zoom-out",
};

function focusSearchBar() {
  window.dispatchEvent(new CustomEvent("focus-search-bar"));
}

function runActiveFile() {
  const { tabs, activeTabId } = useSessionStore.getState();
  const filePath = tabs.find((tab) => tab.id === activeTabId)?.filePath;
  if (filePath) void runFile(filePath);
}

const ACTIONS: Partial<Record<KeybindingId, (activeTabId: string | null) => void>> = {
  "command-palette": focusSearchBar,
  "focus-search": focusSearchBar,
  "toggle-ai-bar": () => {
    const { showAiBar, setShowAiBar } = useAppShellStore.getState();
    setShowAiBar(!showAiBar);
  },
  "new-terminal-tab": () => void openTerminal(),
  "close-tab": (id) => id && closeTabs([id]),
  "next-tab": () => cycleTab(1),
  "prev-tab": () => cycleTab(-1),
  "new-window": openNewWindow,
  "open-folder": () => void chooseFolder(),
  "open-file": () => void chooseFile(),
  "toggle-sidebar": () => useAppShellStore.getState().toggleSidebarCollapsed(),
  "open-settings": () => void openSettingsWindow().catch(notifyError),
  "toggle-tab-bar": () => useAppShellStore.getState().toggleTabBarVisible(),
  "save-file": (id) => id && saveTab(id).catch(notifyError),
  "toggle-word-wrap": () => useSettingsStore.setState(({ wordWrap }) => ({ wordWrap: !wordWrap })),
  "run-file": runActiveFile,
};

function isFocusIn(selector: string): boolean {
  return document.activeElement?.closest(selector) != null;
}

function handleKeyDown(event: KeyboardEvent) {
  const pressed = pressedKeybinding(event);
  if (!pressed) return;

  const isInEditor = isFocusIn(".cm-editor");
  // The keymap of the editor has handled it.
  if (isInEditor && event.defaultPrevented) return;

  const overrides = useSettingsStore.getState().keybindingOverrides;
  const binding = DEFAULT_KEYBINDINGS.find(
    ({ id, when }) => (when === "Global" || isInEditor) && getEffectiveKeybinding(id, overrides) === pressed,
  );
  // Ctrl+S means something to the programs in a terminal.
  if (!binding || (binding.id === "save-file" && isFocusIn(".xterm"))) return;

  const command = EDITOR_COMMANDS[binding.id];
  const action = ACTIONS[binding.id];
  // The rest, like toggling a comment, is up to the editor itself.
  if (!command && !action) return;
  event.preventDefault();
  event.stopPropagation();

  const { activeTabId } = useSessionStore.getState();
  if (command && activeTabId) runEditorCommand(activeTabId, command);
  action?.(activeTabId);
}

export function useKeybindings() {
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
