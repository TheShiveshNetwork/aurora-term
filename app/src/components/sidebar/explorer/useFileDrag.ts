import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { FileNode } from "../../../lib/ipc";
import { trackDrag } from "../../../lib/drag";
import { isWithin, parentDirectory } from "../../../lib/paths";
import type { FileTransfer } from "./useFileTransfers";

const DRAG_THRESHOLD_PX = 5;
const EXPAND_DELAY_MS = 600;

type DropTarget = { kind: "tab-bar" } | { kind: "folder"; folder: string };

interface FileDragOptions {
  root: string;
  treeRef: RefObject<HTMLElement | null>;
  onExpand: (folder: string) => void;
  onTransfer: (transfer: FileTransfer) => void;
  onOpenFile: (path: string) => void;
}

function tabBar() {
  return document.getElementById("aurora-tab-bar");
}

/** Dragging files within the tree, and from other programs into it. */
export function useFileDrag(options: FileDragOptions) {
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const expandTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hoveredFolder = useRef<string | null>(null);
  const latestOptions = useRef(options);
  useEffect(() => {
    latestOptions.current = options;
  });

  const targetAt = useCallback((x: number, y: number): DropTarget | null => {
    const { root, treeRef } = latestOptions.current;
    const element = document.elementFromPoint(x, y);
    if (!element) return null;
    if (tabBar()?.contains(element)) return { kind: "tab-bar" };
    if (!treeRef.current?.contains(element)) return null;
    const row = element.closest<HTMLElement>("[data-path]");
    const path = row?.dataset.path;
    if (!path) return { kind: "folder", folder: root };
    return { kind: "folder", folder: row.dataset.isDir === "true" ? path : parentDirectory(path) };
  }, []);

  const showTarget = useCallback((target: DropTarget | null) => {
    tabBar()?.toggleAttribute("data-drop-target", target?.kind === "tab-bar");
    const folder = target?.kind === "folder" ? target.folder : null;
    if (folder === hoveredFolder.current) return;
    hoveredFolder.current = folder;
    setDropFolder(folder);
    clearTimeout(expandTimer.current);
    if (folder && folder !== latestOptions.current.root) {
      expandTimer.current = setTimeout(() => latestOptions.current.onExpand(folder), EXPAND_DELAY_MS);
    }
  }, []);

  const drop = useCallback((target: DropTarget | null, sources: string[], operation: "copy" | "move") => {
    if (target?.kind === "tab-bar") sources.forEach((path) => latestOptions.current.onOpenFile(path));
    if (target?.kind === "folder") latestOptions.current.onTransfer({ operation, sources, folder: target.folder });
  }, []);

  useEffect(() => {
    const listening = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
      if (payload.type === "leave") {
        showTarget(null);
        return;
      }
      const { x, y } = payload.position.toLogical(window.devicePixelRatio);
      const target = targetAt(x, y);
      if (payload.type === "drop") {
        showTarget(null);
        drop(target, payload.paths, "copy");
      } else {
        showTarget(target);
      }
    });
    return () => {
      listening.then((stop) => stop()).catch(console.error);
      showTarget(null);
    };
  }, [targetAt, showTarget, drop]);

  const startDrag = (event: MouseEvent, node: FileNode) => {
    if (event.button !== 0) return;
    let isDragging = false;
    let target: DropTarget | null = null;
    trackDrag(
      event,
      ({ dx, dy, clientX, clientY }) => {
        if (!isDragging && Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) return;
        isDragging = true;
        setDraggedPath(node.path);
        target = targetAt(clientX, clientY);
        if (target?.kind === "tab-bar" && node.is_dir) target = null;
        if (target?.kind === "folder" && isWithin(target.folder, node.path)) target = null;
        showTarget(target);
        document.body.style.cursor = target ? "grabbing" : "no-drop";
      },
      {
        onEnd: () => {
          if (!isDragging) return;
          setDraggedPath(null);
          showTarget(null);
          drop(target, [node.path], "move");
        },
      },
    );
  };

  return { draggedPath, dropFolder, startDrag };
}
