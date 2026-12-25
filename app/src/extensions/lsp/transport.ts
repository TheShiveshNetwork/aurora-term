import type { Transport } from "@codemirror/lsp-client";
import { invoke } from "@tauri-apps/api/core";
import { handleServerClosed, registerLspHandler, unregisterLspHandler } from "./client";

// Heavy servers would otherwise repeat an expensive analysis on every keystroke.
const CHANGE_DELAY_MS = 250;

interface ContentChange {
  range?: unknown;
  text: string;
}

interface DidChangeMessage {
  method: "textDocument/didChange";
  params: {
    textDocument: { uri: string; version: number };
    contentChanges: ContentChange[];
  };
}

function isDidChange(message: unknown): message is DidChangeMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    "method" in message &&
    message.method === "textDocument/didChange"
  );
}

// Servers apply the changes in a message one after another, so the changes of
// two messages can be joined. None may be dropped: most are only a fragment of
// the document.
function join(earlier: DidChangeMessage, later: DidChangeMessage): DidChangeMessage {
  const contentChanges = [...earlier.params.contentChanges, ...later.params.contentChanges];
  return { ...later, params: { ...later.params, contentChanges } };
}

/** Connects a CodeMirror LSP client to a server that the backend runs. */
export function tauriTransport(serverKey: string): Transport {
  const pendingChanges = new Map<string, DidChangeMessage>();
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSend: Promise<void> = Promise.resolve();
  let closed = false;

  // One at a time, because concurrent commands may overtake each other.
  const deliver = (message: string) => {
    lastSend = lastSend.then(async () => {
      if (closed) return;
      try {
        await invoke("lsp_send", { serverKey, message });
      } catch (error) {
        console.warn(`[LSP] send failed for ${serverKey}`, error);
        handleServerClosed(serverKey);
      }
    });
  };

  const deliverChanges = () => {
    clearTimeout(changeTimer);
    changeTimer = undefined;
    for (const change of pendingChanges.values()) deliver(JSON.stringify(change));
    pendingChanges.clear();
  };

  return {
    send(message) {
      const parsed: unknown = JSON.parse(message);
      if (!isDidChange(parsed)) {
        // A request refers to positions in the current document.
        deliverChanges();
        deliver(message);
        return;
      }
      const { uri } = parsed.params.textDocument;
      const earlier = pendingChanges.get(uri);
      pendingChanges.set(uri, earlier ? join(earlier, parsed) : parsed);
      changeTimer ??= setTimeout(deliverChanges, CHANGE_DELAY_MS);
    },
    subscribe(handler) {
      closed = false;
      registerLspHandler(serverKey, handler);
    },
    unsubscribe(handler) {
      closed = true;
      clearTimeout(changeTimer);
      changeTimer = undefined;
      pendingChanges.clear();
      unregisterLspHandler(serverKey, handler);
    },
  };
}
