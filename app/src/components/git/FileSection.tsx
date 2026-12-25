import { useDeferredValue, useState, type MouseEvent, type ReactNode } from "react";
import { FileSymlink, GitMerge, Search, X } from "lucide-react";
import type { GitStatusEntry } from "../../lib/ipc";
import { baseName, parentDirectory } from "../../lib/paths";
import { IconButton } from "../ui/IconButton";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { isConflicted } from "./fileStatus";
import { SectionHeader } from "./SectionHeader";
import { StatusBadge } from "./StatusBadge";


interface FileSectionProps {
  label: string;
  emptyText: string;
  /** `null` while they are loading. */
  files: GitStatusEntry[] | null;
  /** Buttons for all the files. */
  headerActions: ReactNode;
  rowActions: (file: GitStatusEntry) => ReactNode;
  onSelect: (file: GitStatusEntry) => void;
  onOpenFile: (file: GitStatusEntry) => void;
  onContextMenu: (file: GitStatusEntry, event: MouseEvent) => void;
}

export function FileSection({
  label,
  emptyText,
  files,
  headerActions,
  rowActions,
  onSelect,
  onOpenFile,
  onContextMenu,
}: FileSectionProps) {
  const [search, setSearch] = useState<string | null>(null);
  const query = useDeferredValue(search ?? "").trim().toLowerCase();
  const visible = files?.filter(({ path }) => path.toLowerCase().includes(query)) ?? [];

  return (
    <>
      <SectionHeader label={label} count={files?.length ?? null}>
        {files && files.length > 0 && (
          <>
            <IconButton
              title={`Search ${label.toLowerCase()}`}
              onClick={() => setSearch((current) => (current === null ? "" : null))}
              size="small"
            >
              <Search />
            </IconButton>
            {headerActions}
          </>
        )}
      </SectionHeader>

      {search !== null && (
        <div className="flex items-center gap-1.5 px-3 py-1.5 shrink-0 border-b border-outline-variant/60">
          <Search size={12} className="shrink-0 text-on-surface-variant" />
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setSearch(null)}
            placeholder="Filter files…"
            className="flex-1 min-w-0 bg-transparent outline-none text-sm text-on-surface placeholder:text-on-surface-variant/50 cursor-text select-text"
          />
          <IconButton title="Close" onClick={() => setSearch(null)} size="small"><X /></IconButton>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {!files ? (
          <div className="flex items-center justify-center h-full">
            <LoadingSpinner size={14} inline />
          </div>
        ) : visible.length === 0 ? (
          <div className="px-3 py-2 text-[11px] text-white/25">{files.length === 0 ? emptyText : "No matches"}</div>
        ) : (
          visible.map((file) => (
            <FileRow
              key={file.path}
              file={file}
              actions={rowActions(file)}
              onSelect={() => onSelect(file)}
              onOpenFile={() => onOpenFile(file)}
              onContextMenu={(event) => onContextMenu(file, event)}
            />
          ))
        )}
      </div>
    </>
  );
}

interface FileRowProps {
  file: GitStatusEntry;
  actions: ReactNode;
  onSelect: () => void;
  onOpenFile: () => void;
  onContextMenu: (event: MouseEvent) => void;
}

function FileRow({ file, actions, onSelect, onOpenFile, onContextMenu }: FileRowProps) {
  const directory = parentDirectory(file.path);
  return (
    <div
      className="group relative flex items-center gap-1.5 px-3 py-[7px] text-[12px] cursor-pointer transition-colors text-[rgba(232,234,240,0.7)] hover:bg-white/[0.04] hover:text-[#E8EAF0]"
      onClick={onSelect}
      onContextMenu={onContextMenu}
      title={file.path}
    >
      <StatusBadge entry={file} />
      {isConflicted(file) && (
        <span className="shrink-0" title="Merge conflict">
          <GitMerge size={12} color="#EF5350" />
        </span>
      )}
      <span className="truncate flex-1 pr-12">{baseName(file.path)}</span>
      {directory && <span className="text-[10px] truncate max-w-[80px] text-white/25">{directory}</span>}
      <div
        className="absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 rounded bg-surface-container-high"
        onClick={(event) => event.stopPropagation()}
      >
        <IconButton title="Open File" onClick={onOpenFile} size="small"><FileSymlink /></IconButton>
        {actions}
      </div>
    </div>
  );
}
