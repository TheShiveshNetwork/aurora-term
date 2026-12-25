import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { errorMessage } from "../../lib/errors";
import { showTabFromGit } from "../../lib/gitWindow";
import { system, type GitStatusEntry } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { baseName, joinPath } from "../../lib/paths";
import { CommitDiffView } from "../editor/CommitDiffView";
import { IconButton } from "../ui/IconButton";
import { LoadingSpinner } from "../ui/LoadingSpinner";

interface FileDiffPaneProps {
  cwd: string;
  path: string;
  isStaged: boolean;
  /** The diff is loaded again when this changes. */
  status: GitStatusEntry[] | null;
  onOpenFile: () => void;
  onClose: () => void;
}

export function FileDiffPane({ cwd, path, isStaged, status, onOpenFile, onClose }: FileDiffPaneProps) {
  const [diff, setDiff] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    const load = isStaged ? system.gitDiffStaged : system.gitDiffUnstaged;
    load(cwd, path)
      .then((text) => {
        if (!isActive) return;
        setDiff(text);
        setError(null);
      })
      .catch((err) => isActive && setError(errorMessage(err)));
    return () => {
      isActive = false;
    };
  }, [cwd, path, isStaged, status]);

  const openInTab = () => {
    showTabFromGit({
      type: "diff",
      name: baseName(path),
      filePath: joinPath(cwd, path),
      diffContent: diff ?? undefined,
    }).catch(notifyError);
  };

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col select-text bg-surface-container-low">
      <div className="flex items-center justify-between px-3 py-1 min-h-7 shrink-0 border-b border-outline-variant gap-1">
        <span
          className="text-[11px] truncate cursor-pointer hover:underline text-[rgba(232,234,240,0.5)]"
          onClick={onOpenFile}
          title="Open file"
        >
          {path}
        </span>
        <div className="flex items-center gap-0.5">
          {diff && (
            <IconButton title="Open diff in new tab" onClick={openInTab} size="small"><ExternalLink /></IconButton>
          )}
          <IconButton title="Close diff view" onClick={onClose} size="small"><X /></IconButton>
        </div>
      </div>
      {error ? (
        <div className="px-3 py-2 text-[11px] text-error">{error}</div>
      ) : diff === null ? (
        <div className="flex items-center justify-center h-full text-white/25">
          <LoadingSpinner size={16} text="Loading diff..." inline />
        </div>
      ) : diff === "" ? (
        <div className="flex items-center justify-center h-full text-xs text-white/25">No changes</div>
      ) : (
        <CommitDiffView diff={diff} commitHash="" filePath={path} showBreadcrumb={false} collapsible />
      )}
    </div>
  );
}
