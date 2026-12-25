import type { LSPPlugin } from "@codemirror/lsp-client";
import type { EditorView } from "@codemirror/view";
import { notifyError, notifyInfo } from "../../lib/notify";
import { type CodeActionResult, type Command, toFileEdits, type WorkspaceEdit } from "./protocol";

type CodeAction = NonNullable<CodeActionResult>[number];

const MARGIN = 8;

/** Lets the user choose from what the server offers for the selection. */
export async function runCodeActions(view: EditorView, plugin: LSPPlugin, only?: string[]) {
  const { from, to } = view.state.selection.main;
  plugin.client.sync();
  const actions = await plugin.client.request<object, CodeActionResult>("textDocument/codeAction", {
    textDocument: { uri: plugin.uri },
    range: { start: plugin.toPosition(from), end: plugin.toPosition(to) },
    context: { diagnostics: [], only },
  });
  if (!actions?.length) {
    notifyInfo("No code actions available here.");
    return;
  }
  showMenu(view, actions, (action) => applyAction(view, plugin, action).catch(notifyError));
}

async function applyAction(view: EditorView, plugin: LSPPlugin, action: CodeAction) {
  if (typeof action.command === "string") {
    await execute(plugin, action as Command);
    return;
  }
  const { edit, command } = action as Exclude<CodeAction, Command>;
  if (edit) applyEdit(view, plugin, edit);
  if (command) await execute(plugin, command);
}

async function execute(plugin: LSPPlugin, { command, arguments: args = [] }: Command) {
  plugin.client.sync();
  await plugin.client.request("workspace/executeCommand", { command, arguments: args });
}

function applyEdit(view: EditorView, plugin: LSPPlugin, edit: WorkspaceEdit) {
  const files = toFileEdits(edit);
  const changes = files
    .filter(({ uri }) => uri === plugin.uri)
    .flatMap(({ edits }) => edits)
    .map(({ range, newText }) => ({
      from: plugin.fromPosition(range.start),
      to: plugin.fromPosition(range.end),
      insert: newText,
    }));
  if (changes.length > 0) view.dispatch({ changes });
  if (files.some(({ uri }) => uri !== plugin.uri)) {
    notifyInfo("Only this file was changed. The action also has changes for other files.");
  }
}

function showMenu(view: EditorView, actions: CodeAction[], onPick: (action: CodeAction) => void) {
  const cursor = view.coordsAtPos(view.state.selection.main.head);
  if (!cursor) return;

  const listeners = new AbortController();
  const menu = document.createElement("div");
  menu.className = "cm-code-action-menu";
  menu.style.position = "fixed";
  const close = () => {
    listeners.abort();
    menu.remove();
  };

  for (const action of actions) {
    const button = document.createElement("button");
    button.className = "cm-code-action-item";
    button.textContent = action.title;
    button.addEventListener("click", () => {
      close();
      onPick(action);
    });
    menu.append(button);
  }
  document.body.append(menu);
  const { width } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(MARGIN, Math.min(cursor.left, window.innerWidth - width - MARGIN))}px`;
  menu.style.top = `${cursor.bottom + 4}px`;

  const options = { capture: true, signal: listeners.signal };
  window.addEventListener(
    "mousedown",
    (event) => {
      if (!menu.contains(event.target as Node)) close();
    },
    options,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") close();
    },
    options,
  );
}
