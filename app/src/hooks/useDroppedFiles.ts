import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useRef, useState } from "react";

/**
 * Calls `onDrop` with the paths of files from other programs. Resolves to
 * whether files are dragged over the window. Tauri handles such drags itself, so
 * the page gets no events of the browser for them.
 */
export function useDroppedFiles(isEnabled: boolean, onDrop: (paths: string[]) => void): boolean {
  const [isDragging, setIsDragging] = useState(false);
  const latestHandler = useRef(onDrop);
  useEffect(() => {
    latestHandler.current = onDrop;
  });

  useEffect(() => {
    if (!isEnabled) return;
    const listening = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (payload.type === "enter") setIsDragging(payload.paths.length > 0);
      else if (payload.type !== "over") setIsDragging(false);
      if (payload.type === "drop") latestHandler.current(payload.paths);
    });
    return () => {
      setIsDragging(false);
      listening.then((stop) => stop()).catch(console.error);
    };
  }, [isEnabled]);

  return isDragging;
}
