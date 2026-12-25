/**
 * All shortcuts of the app. The settings, the menus and the key handling read
 * them from here, and overrides from the config are in `useSettingsStore`.
 */
export const KEYBINDING_IDS = {
  commandPalette: "command-palette",
  toggleAiBar: "toggle-ai-bar",
  newTerminalTab: "new-terminal-tab",
  closeTab: "close-tab",
  nextTab: "next-tab",
  prevTab: "prev-tab",
  newWindow: "new-window",
  openFolder: "open-folder",
  openFile: "open-file",
  toggleSidebar: "toggle-sidebar",
  focusSearch: "focus-search",
  openSettings: "open-settings",
  toggleTabBar: "toggle-tab-bar",
  saveFile: "save-file",
  find: "find",
  toggleComment: "toggle-comment",
  formatDoc: "format-doc",
  goToDefinition: "go-to-definition",
  peekDefinition: "peek-definition",
  findReferences: "find-references",
  renameSymbol: "rename-symbol",
  runFile: "run-file",
  toggleWordWrap: "toggle-word-wrap",
  zoomIn: "zoom-in",
  zoomOut: "zoom-out",
  selectMatches: "select-matches",
  codeAction: "code-action",
  organizeImports: "organize-imports",
  findNext: "find-next",
  findPrev: "find-prev",
} as const;

export type KeybindingId = (typeof KEYBINDING_IDS)[keyof typeof KEYBINDING_IDS];

type KeybindingWhen = "Global" | "Editor";

export interface KeybindingDef {
  id: KeybindingId;
  command: string;
  keys: string;
  when: KeybindingWhen;
}

export type KeybindingOverrides = Record<string, string>;

export const DEFAULT_KEYBINDINGS: KeybindingDef[] = [
  { id: KEYBINDING_IDS.commandPalette, command: "Command Palette", keys: "Ctrl+P", when: "Global" },
  { id: KEYBINDING_IDS.toggleAiBar, command: "Toggle AI Bar", keys: "Ctrl+K", when: "Global" },
  { id: KEYBINDING_IDS.newTerminalTab, command: "New Terminal Tab", keys: "Ctrl+T", when: "Global" },
  { id: KEYBINDING_IDS.closeTab, command: "Close Tab", keys: "Ctrl+W", when: "Global" },
  { id: KEYBINDING_IDS.nextTab, command: "Next Tab", keys: "Ctrl+Tab", when: "Global" },
  { id: KEYBINDING_IDS.prevTab, command: "Previous Tab", keys: "Ctrl+Shift+Tab", when: "Global" },
  { id: KEYBINDING_IDS.newWindow, command: "New Window", keys: "Ctrl+Shift+N", when: "Global" },
  { id: KEYBINDING_IDS.openFolder, command: "Open Folder", keys: "Ctrl+O", when: "Global" },
  { id: KEYBINDING_IDS.openFile, command: "Open File", keys: "Ctrl+Shift+O", when: "Global" },
  { id: KEYBINDING_IDS.toggleSidebar, command: "Toggle Sidebar", keys: "Ctrl+B", when: "Global" },
  { id: KEYBINDING_IDS.focusSearch, command: "Focus Search Bar", keys: "Ctrl+Shift+F", when: "Global" },
  { id: KEYBINDING_IDS.openSettings, command: "Open Settings", keys: "Ctrl+,", when: "Global" },
  { id: KEYBINDING_IDS.toggleTabBar, command: "Toggle Tab Bar", keys: "Ctrl+Shift+P", when: "Global" },
  { id: KEYBINDING_IDS.saveFile, command: "Save File", keys: "Ctrl+S", when: "Global" },
  { id: KEYBINDING_IDS.find, command: "Find", keys: "Ctrl+F", when: "Editor" },
  { id: KEYBINDING_IDS.toggleComment, command: "Toggle Comment", keys: "Ctrl+/", when: "Editor" },
  { id: KEYBINDING_IDS.formatDoc, command: "Format Document", keys: "Ctrl+Shift+I", when: "Editor" },
  { id: KEYBINDING_IDS.goToDefinition, command: "Go to Definition", keys: "F12", when: "Editor" },
  { id: KEYBINDING_IDS.peekDefinition, command: "Peek Definition", keys: "Alt+F12", when: "Editor" },
  { id: KEYBINDING_IDS.findReferences, command: "Find References", keys: "Shift+F12", when: "Editor" },
  { id: KEYBINDING_IDS.renameSymbol, command: "Rename Symbol", keys: "F2", when: "Editor" },
  { id: KEYBINDING_IDS.runFile, command: "Run / Debug File", keys: "Ctrl+F5", when: "Editor" },
  { id: KEYBINDING_IDS.findNext, command: "Find Next", keys: "F3", when: "Editor" },
  { id: KEYBINDING_IDS.findPrev, command: "Find Previous", keys: "Shift+F3", when: "Editor" },
  { id: KEYBINDING_IDS.zoomIn, command: "Zoom In", keys: "Ctrl+=", when: "Editor" },
  { id: KEYBINDING_IDS.zoomOut, command: "Zoom Out", keys: "Ctrl+-", when: "Editor" },
  { id: KEYBINDING_IDS.selectMatches, command: "Select Matches", keys: "Shift+Ctrl+L", when: "Editor" },
  { id: KEYBINDING_IDS.codeAction, command: "Code Action", keys: "Ctrl+.", when: "Editor" },
  { id: KEYBINDING_IDS.organizeImports, command: "Organize Imports", keys: "Shift+Alt+O", when: "Editor" },
  { id: KEYBINDING_IDS.toggleWordWrap, command: "Toggle Word Wrap", keys: "Alt+Z", when: "Editor" },
];

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const MODIFIERS = ["Ctrl", "Shift", "Alt"];
const KEY_NAMES: Record<string, string> = {
  cmd: "Ctrl",
  meta: "Ctrl",
  " ": "Space",
  "+": "Plus",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
};

function keyName(key: string): string {
  return KEY_NAMES[key.toLowerCase()] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

/** The form that is shown and compared: "shift + ctrl+p" becomes "Ctrl+Shift+P". */
export function formatKeybinding(keys: string): string {
  const parts = keys.split("+").map((part) => keyName(part.trim()));
  return [
    ...MODIFIERS.filter((modifier) => parts.includes(modifier)),
    ...parts.filter((part) => !MODIFIERS.includes(part)),
  ].join("+");
}

/** What the user pressed, or null while only modifiers are down. */
export function pressedKeybinding(event: KeyLike): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(event.key)) return null;
  const pressed = [event.ctrlKey || event.metaKey, event.shiftKey, event.altKey];
  return [...MODIFIERS.filter((_, index) => pressed[index]), keyName(event.key)].join("+");
}

/** The keys of a shortcut, with the overrides of the user. */
export function getEffectiveKeybinding(id: KeybindingId, overrides: KeybindingOverrides): string {
  const defaults = DEFAULT_KEYBINDINGS.find((binding) => binding.id === id)?.keys ?? "";
  return formatKeybinding(overrides[id] || defaults);
}
