import { type Extension, Prec, type Text } from "@codemirror/state";
import type { LSPClient as LspClientType } from "@codemirror/lsp-client";
import { invoke } from "@tauri-apps/api/core";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { EditorView, keymap } from "@codemirror/view";
import { tauriTransport } from "./transport";
import { pathToUri, uriToPath } from "./languageId";
import { type DefinitionResult, type Location, type Range, toLocations } from "./protocol";
import { runCodeActions } from "./codeActions";
import { lspClickable } from "./clickable";
import { openFile } from "../../lib/tabs";
import { system } from "../../lib/ipc";
import { useLoaderStore } from "../../stores/useLoaderStore";
import { notifyError } from "../../lib/notify";
import { centerOnRange } from "../../lib/editorScroll";
import { pathsEqual } from "../../lib/paths";

// One connected client per `(language, project root)` server. The heavy
// `@codemirror/lsp-client` package is dynamically imported here so it lands in
// its own bundle chunk and never bloats the initial editor load.
const clients = new Map<string, Promise<LspClientType>>();

// Server keys (`"{languageId}|{root}"`) that currently have a connected (or
// connecting) LSP client. Used by the editor to suppress the lighter built-in
// Lezer linter for those files.
const activeServers = new Set<string>();

// Holds the dynamically imported module so the synchronous command helpers
// below can reach the library's `jumpToDefinition`/`LSPPlugin` at runtime.
let lspMod: typeof import("@codemirror/lsp-client") | null = null;

// The server keys contain `|` and path separators, which are illegal in Tauri
// event names. So all servers share the `lsp-message` event.
type LspEvent = { server_key: string } & (
  | { type: "message"; message: string }
  // The server died. The backend refuses to start one that keeps crashing.
  | { type: "crashed" }
  // The server was stopped to save memory.
  | { type: "evicted" }
);

const messageHandlers = new Map<string, Set<(msg: string) => void>>();
let lspListener: Promise<UnlistenFn> | null = null;

// Per server, how each open editor connects to it again.
const reconnectHandlers = new Map<string, Set<() => void>>();
// Servers that start again once one of their editors is used.
const evictedServers = new Set<string>();

export function registerLspReconnect(serverKey: string, fn: () => void): () => void {
  const handlers = reconnectHandlers.get(serverKey) ?? new Set();
  reconnectHandlers.set(serverKey, handlers);
  handlers.add(fn);
  return () => {
    handlers.delete(fn);
    if (handlers.size === 0) reconnectHandlers.delete(serverKey);
  };
}

function ensureLspListener(): Promise<UnlistenFn> {
  lspListener ??= getCurrentWebviewWindow().listen<LspEvent>("lsp-message", ({ payload }) => {
    const serverKey = payload.server_key;
    switch (payload.type) {
      case "message":
        messageHandlers.get(serverKey)?.forEach((handler) => handler(payload.message));
        break;
      case "crashed":
        handleServerClosed(serverKey);
        break;
      case "evicted":
        dropClient(serverKey);
        evictedServers.add(serverKey);
        break;
    }
  });
  return lspListener;
}

export function registerLspHandler(serverKey: string, handler: (msg: string) => void): void {
  let set = messageHandlers.get(serverKey);
  if (!set) {
    set = new Set();
    messageHandlers.set(serverKey, set);
  }
  set.add(handler);
}

export function unregisterLspHandler(serverKey: string, handler: (msg: string) => void): void {
  const set = messageHandlers.get(serverKey);
  if (!set) return;
  set.delete(handler);
  if (set.size === 0) messageHandlers.delete(serverKey);
}

function dropClient(serverKey: string): void {
  const client = clients.get(serverKey);
  clients.delete(serverKey);
  activeServers.delete(serverKey);
  messageHandlers.delete(serverKey);
  client?.then((c) => c.disconnect()).catch(() => {});
}

function reconnect(serverKey: string): void {
  evictedServers.delete(serverKey);
  reconnectHandlers.get(serverKey)?.forEach((handler) => handler());
}

/** Replace the client of a dead server by one for a new server process. */
export function handleServerClosed(serverKey: string): void {
  // A crash is noticed by its event and by each failed message.
  if (!clients.has(serverKey)) return;
  dropClient(serverKey);
  reconnect(serverKey);
}

export function isLspActive(languageId: string): boolean {
  const prefix = `${languageId}|`;
  for (const key of activeServers) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

function rootUriFor(root: string | null, filePath: string): string {
  if (root) return pathToUri(root);
  const dir = filePath.replace(/[\\/][^\\/]*$/, "");
  return pathToUri(dir || filePath);
}

async function getOrConnectClient(serverKey: string, rootUri: string): Promise<LspClientType> {
  const existing = clients.get(serverKey);
  if (existing) return existing;

  const promise = (async () => {
    const mod = await import("@codemirror/lsp-client");
    lspMod = mod;
    const { AuroraWorkspace: WorkspaceImpl } = await import("./workspace");

    const client = new mod.LSPClient({
      rootUri,
      extensions: mod.languageServerExtensions(),
      workspace: (c) => new WorkspaceImpl(c),
      // The library defaults to a 3s request timeout, which is far too short
      // for `textDocument/definition` while a server is indexing/re-indexing
      // (e.g. right after a code change). Bump it so Ctrl+click doesn't fail
      // with "Request timed out" on a slow-but-live server.
      timeout: 30_000,
    }).connect(tauriTransport(serverKey));

    activeServers.add(serverKey);

    return client;
  })();

  clients.set(serverKey, promise);
  return promise;
}

// Ensure the server is fetched + spawned, then connect a client for this
// language and return the plugin extension (plus Ctrl+click and code-action
// bindings) bound to `filePath`. The server is scoped to `(language, root)`, so
// unrelated projects of the same language never share state.
//
// `onReady(serverKey)` is invoked once the extensions are resolved so the caller
// can register a reconnect path for the server (see `registerLspReconnect`) that
// re-establishes LSP in-place when the backend relaunches a crashed process.
export async function connectLanguage(
  languageId: string,
  filePath: string,
  root: string | null,
  onReady?: (serverKey: string) => void,
): Promise<Extension[]> {
  const rootUri = rootUriFor(root, filePath);
  const uri = pathToUri(filePath);

  // Open the single `lsp-message` channel before the server can emit anything.
  await ensureLspListener();

  // Spawn the server first so `initialize` has something to talk to. The call
  // returns the `server_key` the rest of the session must use.
  const serverKey: string = await invoke("lsp_ensure_and_start", {
    languageId,
    root: root ?? "",
    filePath,
  });

  const client = await getOrConnectClient(serverKey, rootUri);

  const ctrlClick = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!(event.ctrlKey || event.metaKey)) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null) return false;
      event.preventDefault();
      view.dispatch({ selection: { anchor: pos } });
      void gotoDefinitionAt(view);
      return true;
    },
  });

  // Before the keymap of the library, which opens definitions without scrolling
  // to them. `lspClickable` shows what Ctrl+click would open.
  const keys = Prec.high(
    keymap.of([
      { key: "Mod-.", run: lspCodeAction },
      { key: "Shift-Alt-o", run: lspOrganizeImports },
      {
        key: "F12",
        run: (view) => {
          void gotoDefinitionAt(view);
          return true;
        },
      },
    ]),
  );
  const wakeServer = () => {
    if (evictedServers.has(serverKey)) reconnect(serverKey);
  };
  const wakeOnUse = EditorView.domEventHandlers({ focus: wakeServer, keydown: wakeServer });
  onReady?.(serverKey);
  return [client.plugin(uri, languageId), wakeOnUse, ctrlClick, keys, lspClickable()];
}

export interface PeekResult {
  path: string;
  range: Range;
  lines: { text: string; lineNumber: number; isTarget: boolean }[];
}

function rangeToOffset(doc: Text, range: Range): { from: number; to: number } {
  const startLine = Math.min(Math.max(1, range.start.line + 1), doc.lines);
  const endLine = Math.min(Math.max(1, range.end.line + 1), doc.lines);
  const startLineObj = doc.line(startLine);
  const endLineObj = doc.line(endLine);
  const from = Math.min(startLineObj.from + range.start.character, startLineObj.to);
  const to = Math.min(endLineObj.from + range.end.character, endLineObj.to);
  return { from, to: Math.max(to, from) };
}

/** Lines above and below the definition in a preview. */
const PEEK_MARGIN = 12;

/** Not every server knows all of these. */
const DEFINITION_METHODS = ["textDocument/definition", "textDocument/declaration", "textDocument/typeDefinition"];

/** Where the symbol at the cursor is defined, or null when the server does not know. */
async function findDefinition(view: EditorView): Promise<Location | null> {
  const plugin = lspMod?.LSPPlugin.get(view);
  if (!plugin) {
    notifyError("Language server not ready");
    return null;
  }
  plugin.client.sync();
  const params = {
    textDocument: { uri: plugin.uri },
    position: plugin.toPosition(view.state.selection.main.head),
  };
  for (const method of DEFINITION_METHODS) {
    try {
      const [location] = toLocations(await plugin.client.request<object, DefinitionResult>(method, params));
      if (location) return location;
    } catch (error) {
      console.warn(`[LSP] ${method} failed:`, error);
    }
  }
  return null;
}

function isShownIn(view: EditorView, location: Location): boolean {
  const uri = lspMod?.LSPPlugin.get(view)?.uri;
  return uri !== undefined && pathsEqual(uriToPath(location.uri), uriToPath(uri));
}

/** Shows the definition of the symbol at the cursor, in another tab if it is in another file. */
export async function gotoDefinitionAt(view: EditorView): Promise<void> {
  const { start, stop } = useLoaderStore.getState();
  start();
  try {
    const location = await findDefinition(view);
    if (!location) return;
    if (isShownIn(view, location)) {
      const { from, to } = rangeToOffset(view.state.doc, location.range);
      centerOnRange(view, from, to);
    } else {
      openFile(uriToPath(location.uri), {
        lineNumber: location.range.start.line + 1,
        matchStart: location.range.start.character,
        matchEnd: location.range.end.character,
      });
    }
  } finally {
    stop();
  }
}

/** The lines around a definition, for a preview. */
export async function peekDefinition(view: EditorView): Promise<PeekResult | null> {
  const location = await findDefinition(view);
  if (!location) return null;
  const path = uriToPath(location.uri);
  const text = isShownIn(view, location) ? view.state.doc.toString() : await system.readFileContent(path);

  const { start, end } = location.range;
  const first = Math.max(0, start.line - PEEK_MARGIN);
  const lines = text
    .split(/\r?\n/)
    .slice(first, end.line + PEEK_MARGIN + 1)
    .map((line, index) => ({
      text: line,
      lineNumber: first + index + 1,
      isTarget: first + index >= start.line && first + index <= end.line,
    }));
  return { path, range: location.range, lines };
}

export function lspRenameSymbol(view: EditorView): boolean {
  return lspMod?.renameSymbol(view) ?? false;
}

export function lspFindReferences(view: EditorView): boolean {
  return lspMod?.findReferences(view) ?? false;
}

export function lspFormatDocument(view: EditorView): boolean {
  return lspMod?.formatDocument(view) ?? false;
}

export function lspCodeAction(view: EditorView): boolean {
  const plugin = lspMod?.LSPPlugin.get(view);
  if (!plugin) return false;
  runCodeActions(view, plugin).catch(notifyError);
  return true;
}

export function lspOrganizeImports(view: EditorView): boolean {
  const plugin = lspMod?.LSPPlugin.get(view);
  if (!plugin) return false;
  runCodeActions(view, plugin, ["source.organizeImports"]).catch(notifyError);
  return true;
}

// Vite replaces this module during development. The old one must let go of its
// clients and its listener.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    lspListener?.then((unlisten) => unlisten()).catch(() => {});
    [...clients.keys()].forEach(dropClient);
  });
}
