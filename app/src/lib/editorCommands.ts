export type EditorCommand =
  | "change-all-occurrences"
  | "code-action"
  | "copy"
  | "cut"
  | "find"
  | "find-next"
  | "find-previous"
  | "find-references"
  | "format"
  | "go-to-definition"
  | "organize-imports"
  | "paste"
  | "peek-definition"
  | "rename-symbol"
  | "select-all"
  | "zoom-in"
  | "zoom-out";

/** The code editor of each tab that shows one. */
const editors = new Map<string, (command: EditorCommand) => void>();

/** Runs a command from a menu or a shortcut in the editor of one tab. */
export function runEditorCommand(tabId: string, command: EditorCommand) {
  editors.get(tabId)?.(command);
}

export function registerEditor(tabId: string, run: (command: EditorCommand) => void): () => void {
  editors.set(tabId, run);
  return () => {
    if (editors.get(tabId) === run) editors.delete(tabId);
  };
}
