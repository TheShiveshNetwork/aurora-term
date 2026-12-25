import type { ReactNode } from "react";
import {
  ClipboardCopy, ClipboardList, Copy, CopyMinus, ExternalLink, FolderOpen, FolderPlus, Pencil, Plus, Scissors,
  Terminal, Trash2,
} from "lucide-react";
import { system, type FileNode } from "../../../lib/ipc";
import { notifyError } from "../../../lib/notify";
import { relativePath } from "../../../lib/paths";
import { openInTerminal, openTerminal } from "../../../lib/tabs";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../../ui/MenuView";

export interface FileMenuTarget {
  node: FileNode;
  x: number;
  y: number;
}

interface FileContextMenuProps {
  target: FileMenuTarget;
  root: string;
  onClose: () => void;
  onOpen: () => void;
  onNewEntry: (kind: "file" | "folder") => void;
  onSetClipboard: (operation: "copy" | "move") => void;
  /** Only set when there is something to paste. */
  onPaste?: () => void;
  onRename: () => void;
  onDelete: () => void;
}

function copyText(text: string) {
  navigator.clipboard.writeText(text).catch(notifyError);
}

export function FileContextMenu({ target, root, onClose, onPaste, ...actions }: FileContextMenuProps) {
  const { node, x, y } = target;

  const item = (label: string, icon: ReactNode, action: () => void, danger = false) => (
    <MenuViewItem
      variant="rightclick"
      icon={icon}
      danger={danger}
      onClick={() => {
        onClose();
        action();
      }}
    >
      {label}
    </MenuViewItem>
  );

  return (
    <MenuView variant="rightclick" open onClose={onClose} anchorX={x} anchorY={y}>
      <div className="px-3 pt-1 pb-2 mb-1 border-b border-outline-variant/10 text-sm text-on-surface-variant/60 truncate">
        {node.name}
      </div>
      {item("Copy Name", <ClipboardCopy size={13} />, () => copyText(node.name))}
      {item("Copy Path", <Copy size={13} />, () => copyText(node.path))}
      {item("Copy Relative Path", <CopyMinus size={13} />, () => copyText(relativePath(node.path, root)))}
      <MenuViewSeparator />
      {item("Copy", <Copy size={13} />, () => actions.onSetClipboard("copy"))}
      {item("Cut", <Scissors size={13} />, () => actions.onSetClipboard("move"))}
      {onPaste && item("Paste", <ClipboardList size={13} />, onPaste)}
      <MenuViewSeparator />
      {node.is_dir ? (
        <>
          {item("New File", <Plus size={13} />, () => actions.onNewEntry("file"))}
          {item("New Folder", <FolderPlus size={13} />, () => actions.onNewEntry("folder"))}
          <MenuViewSeparator />
          {item("Open in Integrated Terminal", <Terminal size={13} />, () => void openInTerminal(node.path))}
          {item("Open in New Tab", <ExternalLink size={13} />, () => void openTerminal(node.path))}
        </>
      ) : (
        item("Open", <FolderOpen size={13} />, actions.onOpen)
      )}
      {item("Reveal in Explorer", <ExternalLink size={13} />, () => {
        system.revealInExplorer(node.path).catch(notifyError);
      })}
      <MenuViewSeparator />
      {item("Rename", <Pencil size={13} />, actions.onRename)}
      {item("Delete", <Trash2 size={13} />, actions.onDelete, true)}
    </MenuView>
  );
}
