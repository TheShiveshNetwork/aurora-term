import { useEffect } from "react";
import { system } from "../lib/ipc";
import { baseName, isWithin, joinPath, pathsEqual, relativePath } from "../lib/paths";
import { useSessionStore } from "../stores/useSessionStore";
import { useTauriEvent } from "./useTauriEvent";

const SEPARATOR = "\n";

function setMissing(path: string, missing: boolean) {
  const { tabs, updateTab } = useSessionStore.getState();
  for (const tab of tabs) {
    if (tab.type !== "file" || !tab.filePath || (tab.missing ?? false) === missing) continue;
    if (pathsEqual(tab.filePath, path)) updateTab(tab.id, { missing });
  }
}

/** Keeps the file tabs in step with what happens to their files. */
export function useOpenFiles() {
  // As one string, so that only another set of files restarts the watcher.
  const watched = useSessionStore((state) => {
    const paths = state.tabs.flatMap((tab) => (tab.type === "file" && tab.filePath ? [tab.filePath] : []));
    return [...new Set(paths)].sort().join(SEPARATOR);
  });

  useEffect(() => {
    system
      .watchFiles(watched ? watched.split(SEPARATOR) : [])
      .catch((error) => console.warn("Failed to watch the open files:", error));
  }, [watched]);

  useTauriEvent<string>("file-deleted", (path) => setMissing(path, true));
  // It can come back, for example with the next checkout.
  useTauriEvent<string>("file-content-changed", (path) => setMissing(path, false));

  useTauriEvent<{ old_path: string; new_path: string }>("file-renamed", ({ old_path, new_path }) => {
    const { tabs, updateTab } = useSessionStore.getState();
    for (const tab of tabs) {
      // A renamed folder moves the files in it.
      if (tab.type !== "file" || !tab.filePath || !isWithin(tab.filePath, old_path)) continue;
      const filePath = pathsEqual(tab.filePath, old_path)
        ? new_path
        : joinPath(new_path, relativePath(tab.filePath, old_path));
      updateTab(tab.id, {
        filePath,
        name: tab.manuallyRenamed ? tab.name : baseName(filePath),
        missing: false,
      });
    }
  });
}
