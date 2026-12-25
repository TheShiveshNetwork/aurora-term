import { useEffect } from "react";
import { type EditorCommand, runEditorCommand } from "../../lib/editorCommands";
import { notifyError } from "../../lib/notify";
import { onClosePopups } from "../../lib/popups";
import { runFile } from "../../lib/runFile";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../ui/MenuView";

function clearTerminal(sessionId: string) {
  window.dispatchEvent(new CustomEvent("terminal-clear", { detail: { sessionId } }));
  useBlockStore.getState().clearBlocks(sessionId);
  useAppShellStore.getState().clearSessionInteracted(sessionId);
}

async function pasteIntoInput(tabId: string) {
  const text = await navigator.clipboard.readText();
  if (text) useAppShellStore.getState().appendCommandInput(tabId, text);
}

/** The context menu of the terminal, the command bar and the editor. */
export function AppContextMenu() {
  const menu = useAppShellStore((state) => state.contextMenu);
  const activeTabId = useSessionStore((state) => state.activeTabId);
  const close = useAppShellStore.getState().clearContextMenu;
  useEffect(() => onClosePopups(close), [close]);

  if (!menu || !activeTabId) return null;
  const { source, selectedText, filePath } = menu;

  const item = (label: string, action: () => void, danger = false) => (
    <MenuViewItem
      variant="rightclick"
      danger={danger}
      onClick={() => {
        close();
        action();
      }}
    >
      {label}
    </MenuViewItem>
  );
  const editorItem = (label: string, command: EditorCommand) =>
    item(label, () => runEditorCommand(activeTabId, command));

  if (source === "file") {
    return (
      <MenuView variant="rightclick" open anchorX={menu.x} anchorY={menu.y} onClose={close}>
        {editorItem("Copy", "copy")}
        {editorItem("Cut", "cut")}
        {editorItem("Paste", "paste")}
        <MenuViewSeparator />
        {editorItem("Select All", "select-all")}
        {editorItem("Change All Occurrences", "change-all-occurrences")}
        <MenuViewSeparator />
        {editorItem("Go to Definition", "go-to-definition")}
        {editorItem("Peek Definition", "peek-definition")}
        {editorItem("Find All References", "find-references")}
        {editorItem("Rename Symbol", "rename-symbol")}
        <MenuViewSeparator />
        {editorItem("Format Document", "format")}
        {filePath && item("Run / Debug", () => void runFile(filePath))}
      </MenuView>
    );
  }

  return (
    <MenuView variant="rightclick" open anchorX={menu.x} anchorY={menu.y} onClose={close}>
      {selectedText && item("Copy", () => void navigator.clipboard.writeText(selectedText).catch(notifyError))}
      {item("Paste", () => void pasteIntoInput(activeTabId).catch(notifyError))}
      {source === "terminal" && (
        <>
          <MenuViewSeparator />
          {item("Clear Terminal", () => clearTerminal(activeTabId), true)}
        </>
      )}
    </MenuView>
  );
}
