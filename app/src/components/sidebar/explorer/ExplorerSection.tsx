import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { CopyMinus, FilePlus, FolderPlus, RefreshCw } from "lucide-react";
import { system, type FileNode } from "../../../lib/ipc";
import { notifyError, notifyInfo } from "../../../lib/notify";
import { baseName, parentDirectory, pathsEqual } from "../../../lib/paths";
import { closeAllPopups, onClosePopups } from "../../../lib/popups";
import { CollapsibleSection } from "../CollapsibleSection";
import { IconButton } from "../../ui/IconButton";
import type { SectionLayout } from "../useSectionLayout";
import { DeleteDialog } from "./DeleteDialog";
import { FileContextMenu, type FileMenuTarget } from "./FileContextMenu";
import { NameInput } from "./NameInput";
import { NodeRow } from "./NodeRow";
import { ReplaceDialog } from "./ReplaceDialog";
import { deleteNodes } from "./fileNodes";
import { indentOf } from "./indent";
import { treeRows } from "./treeRows";
import { useFileDrag } from "./useFileDrag";
import { useFileTransfers } from "./useFileTransfers";
import { useFileTree } from "./useFileTree";

type EntryKind = "file" | "folder";

/** A file that was copied or cut. */
export interface FileClipboard {
  path: string;
  operation: "copy" | "move";
}

interface ExplorerSectionProps {
  clipboard: FileClipboard | null;
  onClipboardChange: (clipboard: FileClipboard | null) => void;
  root: string;
  activeFilePath?: string;
  layout: SectionLayout;
  onOpenFile: (path: string) => void;
}

/** Create `name` in `folder`, together with the folders it names on the way. */
async function createEntry(folder: string, name: string, kind: EntryKind): Promise<string> {
  const names = name.split(/[\\/]/).filter(Boolean);
  let path = folder;
  for (const [index, part] of names.entries()) {
    const isLast = index === names.length - 1;
    const existing = isLast ? undefined : (await system.readDir(path)).find((node) => node.name === part);
    path = existing?.path ?? (await system.createPath(path, part, !isLast || kind === "folder"));
  }
  return path;
}

export function ExplorerSection({ root, activeFilePath, layout, clipboard, onClipboardChange, onOpenFile }: ExplorerSectionProps) {
  const { listings, expanded, error, isLoading, expand, collapse, collapseAll, reveal, refresh } = useFileTree(root);
  const { transfer, question } = useFileTransfers(refresh);
  const treeRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLDivElement>(null);

  const [cursor, setCursor] = useState(activeFilePath);
  const [selected, setSelected] = useState<FileNode[]>([]);
  const [menu, setMenu] = useState<FileMenuTarget | null>(null);
  const [newEntry, setNewEntry] = useState<{ folder: string; kind: EntryKind } | null>(null);
  const [renamedPath, setRenamedPath] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<FileNode[]>([]);

  const { draggedPath, dropFolder, startDrag } = useFileDrag({
    root,
    treeRef,
    onExpand: expand,
    onTransfer: transfer,
    onOpenFile,
  });

  const rows = useMemo(
    () => treeRows(root, { listings, expanded, newEntryFolder: newEntry?.folder }),
    [root, listings, expanded, newEntry],
  );

  useEffect(() => {
    setCursor(activeFilePath);
    if (activeFilePath) reveal(activeFilePath).catch(console.warn);
  }, [activeFilePath, reveal]);

  const isCursorVisible = rows.some((row) => row.kind === "node" && row.node.path === cursor);
  useEffect(() => {
    if (isCursorVisible) activeRowRef.current?.scrollIntoView({ block: "nearest" });
  }, [cursor, isCursorVisible]);

  useEffect(
    () =>
      onClosePopups(() => {
        setMenu(null);
        setToDelete([]);
      }),
    [],
  );

  const selectNode = (node: FileNode, event: MouseEvent) => {
    if (event.shiftKey && cursor) {
      const nodes = rows.flatMap((row) => (row.kind === "node" ? [row.node] : []));
      const from = nodes.findIndex(({ path }) => path === cursor);
      const to = nodes.indexOf(node);
      if (from >= 0) {
        setSelected(nodes.slice(Math.min(from, to), Math.max(from, to) + 1));
        return;
      }
    }
    setCursor(node.path);
    if (event.ctrlKey || event.metaKey) {
      setSelected((previous) => {
        const others = previous.filter(({ path }) => path !== node.path);
        return others.length === previous.length ? [...previous, node] : others;
      });
    } else {
      setSelected([node]);
    }
  };

  const handleClick = (node: FileNode, event: MouseEvent) => {
    selectNode(node, event);
    if (event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (!node.is_dir) onOpenFile(node.path);
    else if (expanded.has(node.path)) collapse(node.path);
    else void expand(node.path);
  };

  const handleContextMenu = (node: FileNode, event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    closeAllPopups();
    if (!selected.some(({ path }) => path === node.path)) setSelected([node]);
    setCursor(node.path);
    setMenu({ node, x: event.clientX, y: event.clientY });
  };

  const handleDeleted = () => {
    setToDelete([]);
    setSelected([]);
    void refresh();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Delete" || selected.length === 0) return;
    event.preventDefault();
    if (event.shiftKey) deleteNodes(selected).catch(notifyError).finally(handleDeleted);
    else setToDelete(selected);
  };

  const startNewEntry = (folder: string, kind: EntryKind) => {
    if (!layout.isOpen) layout.onToggle();
    if (folder !== root) void expand(folder);
    setNewEntry({ folder, kind });
  };

  const submitNewEntry = async (name: string) => {
    if (!newEntry) return;
    setNewEntry(null);
    try {
      const path = await createEntry(newEntry.folder, name, newEntry.kind);
      await refresh();
      await reveal(path);
      if (newEntry.kind === "file") onOpenFile(path);
      else setCursor(path);
    } catch (e) {
      notifyError(e);
    }
  };

  const submitRename = async (path: string, name: string) => {
    setRenamedPath(null);
    try {
      await system.renamePath(path, name);
      setSelected([]);
      await refresh();
    } catch (e) {
      notifyError(e);
    }
  };

  const paste = (target: FileNode) => {
    if (!clipboard) return;
    const folder = target.is_dir ? target.path : parentDirectory(target.path);
    if (pathsEqual(parentDirectory(clipboard.path), folder)) {
      notifyInfo(`${baseName(clipboard.path)} is already in this folder`);
      return;
    }
    transfer({ operation: clipboard.operation, sources: [clipboard.path], folder });
    if (clipboard.operation === "move") onClipboardChange(null);
  };

  return (
    <>
      <CollapsibleSection
        label={baseName(root)}
        layout={layout}
        loading={isLoading}
        controls={
          <>
            <IconButton title="New File" onClick={() => startNewEntry(root, "file")}>
              <FilePlus size={13} />
            </IconButton>
            <IconButton title="New Folder" onClick={() => startNewEntry(root, "folder")}>
              <FolderPlus size={13} />
            </IconButton>
            <IconButton title="Refresh" onClick={refresh}>
              <RefreshCw size={12} />
            </IconButton>
            <IconButton title="Collapse All" onClick={collapseAll}>
              <CopyMinus size={12} />
            </IconButton>
          </>
        }
      >
        {error ? (
          <div className="text-[11px] p-3 whitespace-pre-wrap break-words leading-relaxed select-text text-[#FF6B6B]">
            {error}
          </div>
        ) : (
          <div
            ref={treeRef}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className={`min-h-full outline-none transition-colors ${dropFolder === root ? "bg-[rgba(79,140,255,0.06)]" : ""}`}
          >
            {rows.map((row) => {
              if (row.kind === "message") {
                return (
                  <div
                    key={`message ${row.folder}`}
                    data-path={row.folder}
                    data-is-dir
                    className="text-sm italic py-1 text-on-surface-variant/60"
                    style={{ paddingLeft: indentOf(row.depth) + 10 }}
                  >
                    {row.text}
                  </div>
                );
              }
              if (row.kind === "new-entry") {
                return (
                  <div
                    key="new-entry"
                    className="flex items-center min-h-6 py-1 pr-2"
                    style={{ paddingLeft: indentOf(row.depth) + 10 }}
                  >
                    <NameInput
                      placeholder={`${newEntry?.kind} name`}
                      onSubmit={submitNewEntry}
                      onCancel={() => setNewEntry(null)}
                    />
                  </div>
                );
              }
              const { node, depth, isOpen } = row;
              const isActive = node.path === cursor;
              return (
                <NodeRow
                  key={node.path}
                  ref={isActive ? activeRowRef : undefined}
                  node={node}
                  depth={depth}
                  isOpen={isOpen}
                  isActive={isActive}
                  isSelected={selected.some(({ path }) => path === node.path)}
                  isDragged={node.path === draggedPath}
                  isDropTarget={node.path === dropFolder}
                  onClick={(event) => handleClick(node, event)}
                  onMouseDown={(event) => startDrag(event, node)}
                  onContextMenu={(event) => handleContextMenu(node, event)}
                  nameInput={
                    node.path === renamedPath && (
                      <NameInput
                        initialValue={node.name}
                        onSubmit={(name) => submitRename(node.path, name)}
                        onCancel={() => setRenamedPath(null)}
                      />
                    )
                  }
                />
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {menu && (
        <FileContextMenu
          target={menu}
          root={root}
          onClose={() => setMenu(null)}
          onOpen={() => onOpenFile(menu.node.path)}
          onNewEntry={(kind) => startNewEntry(menu.node.path, kind)}
          onSetClipboard={(operation) => onClipboardChange({ path: menu.node.path, operation })}
          onPaste={clipboard ? () => paste(menu.node) : undefined}
          onRename={() => setRenamedPath(menu.node.path)}
          onDelete={() => setToDelete(selected)}
        />
      )}
      {toDelete.length > 0 && (
        <DeleteDialog nodes={toDelete} onClose={() => setToDelete([])} onDeleted={handleDeleted} />
      )}
      {question && <ReplaceDialog name={question.name} onAnswer={question.answer} />}
    </>
  );
}
