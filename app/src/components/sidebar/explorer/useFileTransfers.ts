import { useCallback, useEffect, useRef, useState } from "react";
import { system } from "../../../lib/ipc";
import { notifyError } from "../../../lib/notify";
import { baseName, joinPath, parentDirectory, pathsEqual } from "../../../lib/paths";

export interface FileTransfer {
  operation: "copy" | "move";
  sources: string[];
  folder: string;
}

interface ReplaceQuestion {
  name: string;
  answer: (replace: boolean) => void;
}

/**
 * Copies and moves files, one after the other. `question` is set while the user
 * has to decide about a name that is taken.
 */
export function useFileTransfers(onDone: () => void) {
  const [question, setQuestion] = useState<ReplaceQuestion | null>(null);
  const queue = useRef(Promise.resolve());
  const latestOnDone = useRef(onDone);
  useEffect(() => {
    latestOnDone.current = onDone;
  }, [onDone]);

  const askToReplace = useCallback(
    (name: string) =>
      new Promise<boolean>((resolve) => {
        setQuestion({
          name,
          answer: (replace) => {
            setQuestion(null);
            resolve(replace);
          },
        });
      }),
    [],
  );

  const transfer = useCallback(
    ({ operation, sources, folder }: FileTransfer) => {
      const run = async () => {
        for (const source of sources) {
          if (pathsEqual(parentDirectory(source), folder)) continue;
          const name = baseName(source);
          try {
            const isTaken = await system.pathExists(joinPath(folder, name));
            if (isTaken && !(await askToReplace(name))) continue;
            const transferPath = operation === "copy" ? system.copyPath : system.movePath;
            await transferPath(source, folder, isTaken);
          } catch (e) {
            notifyError(e);
          }
        }
        latestOnDone.current();
      };
      queue.current = queue.current.then(run);
    },
    [askToReplace],
  );

  return { transfer, question };
}
