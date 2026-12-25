import type { Compartment } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useLoaderStore } from "../../stores/useLoaderStore";
import { connectLanguage, isLspActive, registerLspReconnect } from "./client";

/**
 * Connects an editor to the language server of its file, and again each time the
 * server was replaced. The extensions of the server go into `compartment`.
 */
export function attachLanguageServer(
  view: EditorView,
  compartment: Compartment,
  languageId: string,
  filePath: string,
): () => void {
  const root = useAppShellStore.getState().projectDir || null;
  let detached = false;
  let unregister: (() => void) | undefined;

  const connect = async () => {
    const extensions = await connectLanguage(languageId, filePath, root, (serverKey) => {
      if (!detached) unregister ??= registerLspReconnect(serverKey, reconnect);
    });
    if (!detached) view.dispatch({ effects: compartment.reconfigure(extensions) });
  };
  const reconnect = () => {
    connect().catch((error) => console.error(`Failed to connect to the ${languageId} server again:`, error));
  };

  // Only the start of a server takes long enough to show it.
  const showsProgress = !isLspActive(languageId);
  const { start, stop } = useLoaderStore.getState();
  if (showsProgress) start();
  connect()
    .catch((error) => console.error(`Failed to connect to the ${languageId} server:`, error))
    .finally(() => {
      if (showsProgress) stop();
    });

  return () => {
    detached = true;
    unregister?.();
  };
}
