import { useEffect, useState } from "react";
import { ChevronDown, FileSymlink, X } from "lucide-react";
import { system, type GitStatusEntry } from "../../lib/ipc";
import { CommitDiffView } from "../editor/CommitDiffView";
import { IconButton } from "../ui/IconButton";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { StatusBadge } from "./StatusBadge";

/** Each diff is a git process of its own, and there can be hundreds of files. */
const PARALLEL_DIFFS = 4;

interface FileDiff {
  /** `null` when it could not be loaded. */
  text: string | null;
  added: number;
  removed: number;
}

function parseDiff(text: string): FileDiff {
  const lines = text.split("\n");
  return {
    text,
    added: lines.filter((line) => line.startsWith("+")).length,
    removed: lines.filter((line) => line.startsWith("-")).length,
  };
}

/** The unstaged changes of all `files`, by path. */
function useDiffs(cwd: string, files: GitStatusEntry[]) {
  const [diffs, setDiffs] = useState<Record<string, FileDiff>>({});

  useEffect(() => {
    let isActive = true;
    const queue = files.map(({ path }) => path);
    const loadNext = async () => {
      for (let path = queue.shift(); path !== undefined && isActive; path = queue.shift()) {
        const loadedPath = path;
        const diff = await system
          .gitDiffUnstaged(cwd, loadedPath)
          .then(parseDiff)
          .catch((): FileDiff => ({ text: null, added: 0, removed: 0 }));
        if (isActive) setDiffs((current) => ({ ...current, [loadedPath]: diff }));
      }
    };
    for (let i = 0; i < PARALLEL_DIFFS; i++) void loadNext();
    return () => {
      isActive = false;
    };
  }, [cwd, files]);

  return diffs;
}

function LineCounts({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="ml-1 space-x-1 shrink-0">
      {added > 0 && <span className="text-[rgba(80,227,194,0.7)]">+{added}</span>}
      {removed > 0 && <span className="text-[rgba(255,107,107,0.7)]">-{removed}</span>}
    </span>
  );
}

interface ChangesDiffViewProps {
  files: GitStatusEntry[];
  cwd: string;
  onClose: () => void;
  onOpenFile: (path: string) => void;
}

export function ChangesDiffView({ files, cwd, onClose, onOpenFile }: ChangesDiffViewProps) {
  const diffs = useDiffs(cwd, files);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const loaded = files.flatMap(({ path }) => diffs[path] ?? []);
  const added = loaded.reduce((sum, diff) => sum + diff.added, 0);
  const removed = loaded.reduce((sum, diff) => sum + diff.removed, 0);

  return (
    <div className="flex flex-col h-full select-text">
      <div className="flex items-center justify-between px-3 py-2 shrink-0 border-b border-outline-variant gap-1">
        <span className="text-[11px] truncate text-[rgba(232,234,240,0.5)]">
          {files.length} changed {files.length === 1 ? "file" : "files"}
          <LineCounts added={added} removed={removed} />
        </span>
        <IconButton title="Close changes view" onClick={onClose} size="small"><X /></IconButton>
      </div>

      <div className="flex-1 overflow-y-auto">
        {files.map((file) => {
          const diff = diffs[file.path];
          const isExpanded = expanded[file.path] ?? false;
          return (
            <div key={file.path} className="border-b border-outline-variant">
              <div
                className="group flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-white/[0.03] transition-colors"
                onClick={() => setExpanded((current) => ({ ...current, [file.path]: !isExpanded }))}
              >
                <ChevronDown
                  size={12}
                  className={`shrink-0 text-white/30 transition-transform duration-150 ${isExpanded ? "" : "-rotate-90"}`}
                />
                <StatusBadge entry={file} />
                <span className="text-[12px] truncate flex-1 text-[rgba(232,234,240,0.75)]">{file.path}</span>
                {diff ? (
                  <span className="text-[10px] font-medium">
                    <LineCounts added={diff.added} removed={diff.removed} />
                  </span>
                ) : (
                  <LoadingSpinner size={10} inline className="opacity-40" />
                )}
                <IconButton
                  title="Open file"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenFile(file.path);
                  }}
                  size="small"
                >
                  <FileSymlink />
                </IconButton>
              </div>

              {isExpanded && diff && (
                <div className="border-t border-outline-variant max-h-[500px] overflow-y-auto">
                  {diff.text === null ? (
                    <div className="px-3 py-2 text-[11px] text-error">Failed to load the diff</div>
                  ) : (
                    <CommitDiffView diff={diff.text} commitHash="" filePath={file.path} showBreadcrumb={false} collapsible />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
