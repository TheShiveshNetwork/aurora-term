import type { MouseEvent, ReactNode, Ref } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen } from "lucide-react";
import type { FileNode } from "../../../lib/ipc";
import { FileIcon } from "./FileIcon";
import { indentOf } from "./indent";

interface NodeRowProps {
  ref?: Ref<HTMLDivElement>;
  node: FileNode;
  depth: number;
  isOpen: boolean;
  isActive: boolean;
  isSelected: boolean;
  isDragged: boolean;
  isDropTarget: boolean;
  /** Takes the place of the name while the user changes it. */
  nameInput?: ReactNode;
  onClick: (event: MouseEvent) => void;
  onMouseDown: (event: MouseEvent) => void;
  onContextMenu: (event: MouseEvent) => void;
}

function background({ isActive, isSelected, isDropTarget }: NodeRowProps): string {
  if (isActive) return "bg-[rgba(79,140,255,0.12)]";
  if (isDropTarget) return "bg-[rgba(79,140,255,0.10)]";
  return isSelected ? "bg-[rgba(79,140,255,0.06)]" : "";
}

export function NodeRow(props: NodeRowProps) {
  const { ref, node, depth, isOpen, isActive, isDragged, isDropTarget, nameInput } = props;
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  const FolderIcon = isOpen ? FolderOpen : Folder;

  return (
    <div
      ref={ref}
      onMouseDown={nameInput ? undefined : props.onMouseDown}
      onClick={nameInput ? undefined : props.onClick}
      onContextMenu={nameInput ? undefined : props.onContextMenu}
      title={nameInput ? undefined : node.name}
      data-path={node.path}
      data-is-dir={node.is_dir}
      className={`relative flex items-center gap-1.5 min-h-6 py-1 pr-2 border-l-2 cursor-pointer select-none transition-colors ${
        isActive ? "border-[rgba(79,140,255,0.55)]" : "border-transparent"
      } ${isDragged ? "opacity-40" : ""} ${background(props)}`}
      style={{ paddingLeft: indentOf(depth) }}
    >
      {isDropTarget && (
        <div className="absolute top-0 inset-x-0 h-[2px] pointer-events-none z-10 rounded-b-[1px] bg-[#4F8CFF] shadow-[0_0_6px_rgba(79,140,255,0.5)]" />
      )}
      {node.is_dir ? (
        <>
          <Chevron size={11} className="shrink-0 text-[rgba(232,234,240,0.35)]" />
          <FolderIcon size={12} className="shrink-0 text-[#61AFEF]" />
        </>
      ) : (
        <FileIcon name={node.name} isActive={isActive} isIgnored={!!node.is_gitignored} />
      )}
      {nameInput || (
        <span
          className={`flex-1 min-w-0 truncate text-sm leading-[1.4] ${node.is_gitignored ? "italic opacity-60" : ""}`}
        >
          {node.name}
        </span>
      )}
    </div>
  );
}
