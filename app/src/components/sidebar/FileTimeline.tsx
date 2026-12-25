import { useEffect, useState } from "react";
import { GitCommitHorizontal } from "lucide-react";
import { errorMessage } from "../../lib/errors";
import { showCommitDiff } from "../../lib/gitWindow";
import { system, type GitCommit } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { relativeDate } from "../../lib/time";

/** Mount it with a key for the file, because its state belongs to one file. */
export function FileTimeline({ cwd, filePath }: { cwd: string; filePath?: string }) {
  const [commits, setCommits] = useState<GitCommit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cwd || !filePath) return;
    let isActive = true;
    system
      .getGitFileLog(cwd, filePath)
      .then((log) => isActive && setCommits(log.commits))
      .catch((err) => isActive && setError(errorMessage(err)));
    return () => {
      isActive = false;
    };
  }, [cwd, filePath]);

  if (!filePath) return <Message text="No file open" />;
  if (error) return <Message text={error} />;
  if (!commits) {
    return (
      <div className="flex items-center justify-center py-4 text-sm text-white/25">
        <GitCommitHorizontal size={13} className="mr-2 animate-pulse" />
        Loading history...
      </div>
    );
  }
  if (commits.length === 0) return <Message text="No history for this file" />;

  return commits.map(({ hash, message, date }) => (
    <div
      key={hash}
      className="flex items-center gap-2 px-3 py-1.5 cursor-pointer transition-colors border-b border-outline-variant/5 last:border-b-0 hover:bg-white/[0.03]"
      onClick={() => showCommitDiff(cwd, filePath, hash).catch(notifyError)}
    >
      <span className="text-[10px] text-white/30">◆</span>
      <span className="flex-1 min-w-0 truncate text-sm text-white/65">{message}</span>
      <span className="shrink-0 text-xs text-white/25">{relativeDate(date)}</span>
    </div>
  ));
}

function Message({ text }: { text: string }) {
  return <div className="px-3 py-2 text-sm text-white/25">{text}</div>;
}
