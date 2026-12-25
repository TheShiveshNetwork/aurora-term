import { useState } from "react";
import { type AttachedFile, readAttachment } from "../lib/agent/prompt";
import { system } from "../lib/ipc";
import { notifyError } from "../lib/notify";

/** The files that go along with the next message to the agent. */
export function useAttachedFiles() {
  const [files, setFiles] = useState<AttachedFile[]>([]);

  const add = async (paths: string[]) => {
    try {
      const added = await Promise.all(paths.map(readAttachment));
      setFiles((current) => [
        ...current,
        ...added.filter((file) => !current.some((other) => other.path === file.path)),
      ]);
    } catch (error) {
      notifyError(error);
    }
  };

  const pick = async () => {
    try {
      const path = await system.selectFile();
      if (path) await add([path]);
    } catch (error) {
      notifyError(error);
    }
  };

  return {
    files,
    add,
    pick,
    remove: (index: number) => setFiles((current) => current.filter((_, i) => i !== index)),
    clear: () => setFiles([]),
  };
}
