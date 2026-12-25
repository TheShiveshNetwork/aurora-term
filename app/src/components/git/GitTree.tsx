import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { showCommitDiff } from "../../lib/gitWindow";
import { system, type ChangedFile } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ScrollLoader } from "../ui/ScrollLoader";
import { CommitFiles, CommitRow } from "./CommitRow";
import { buildCommitGraph, isMainBranch, LANE_WIDTH, layOutCommits } from "./commitGraph";
import { GraphCanvas } from "./GraphCanvas";
import { useGitLog } from "./useGitLog";

export interface GitTreeHandle {
  reload: () => void;
}

interface GitTreeProps {
  cwd: string;
  /** `expanded` has more columns and shows all branches, not only the main ones. */
  variant?: "compact" | "expanded";
  branchNames?: string[];
  ref?: Ref<GitTreeHandle>;
}

export function GitTree({ cwd, variant = "compact", branchNames, ref }: GitTreeProps) {
  const isWide = variant === "expanded";
  const { log, error, isLoadingMore, reload, loadMore } = useGitLog(cwd, branchNames);
  useImperativeHandle(ref, () => ({ reload: () => void reload() }), [reload]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [expandedHash, setExpandedHash] = useState<string | null>(null);
  const [filesByCommit, setFilesByCommit] = useState<Record<string, ChangedFile[]>>({});

  const graph = useMemo(() => {
    if (!log) return null;
    const isShown = (name: string) => isWide || name === log.current_branch || isMainBranch(name);
    return buildCommitGraph(log, log.branches.filter(({ name }) => isShown(name)));
  }, [log, isWide]);

  const expandedFiles = expandedHash === null ? undefined : filesByCommit[expandedHash];
  const layout = useMemo(() => layOutCommits(log?.commits ?? [], expandedHash, expandedFiles), [log, expandedHash, expandedFiles]);

  const toggle = async (hash: string) => {
    if (hash === expandedHash) {
      setExpandedHash(null);
      return;
    }
    setExpandedHash(hash);
    if (filesByCommit[hash]) return;
    try {
      const files = await system.getGitCommitFiles(cwd, hash);
      setFilesByCommit((current) => ({ ...current, [hash]: files }));
    } catch (err) {
      setExpandedHash(null);
      notifyError(err);
    }
  };

  if (!cwd) return <Message text="No workspace open" />;
  if (!log || !graph) return error ? <Message text={error} /> : <LoadingSpinner text="Loading commits..." />;
  if (log.commits.length === 0) return <Message text="No commits yet" />;

  const graphWidth = graph.laneCount * LANE_WIDTH + 4;
  return (
    <div
      ref={scrollRef}
      className={`flex flex-col flex-1 min-h-0 select-text overflow-x-hidden overflow-y-auto ${isWide ? "font-mono text-xs" : ""}`}
    >
      {isWide && (
        <div className="flex items-center gap-1 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider select-none sticky top-0 z-10 shrink-0 text-white/30 bg-surface-container-low">
          <div className="shrink-0" style={{ width: graphWidth }} />
          <span className="flex-1 min-w-0">Message</span>
          <span className="w-24 shrink-0 hidden md:inline">Author</span>
          <span className="w-20 shrink-0">Hash</span>
          <span className="w-16 shrink-0 text-right">Date</span>
        </div>
      )}

      <div className="relative">
        <div className="absolute left-2 top-0 pointer-events-none">
          <GraphCanvas
            commits={log.commits}
            graph={graph}
            bounds={layout.bounds}
            width={graphWidth}
            height={layout.height}
            hasFullLanes={isWide}
          />
        </div>
        <ScrollLoader loading={isLoadingMore} hasMore={log.has_more} onLoadMore={loadMore} scrollContainerRef={scrollRef}>
          {log.commits.map((commit) => (
            <div key={commit.hash}>
              <CommitRow
                commit={commit}
                graph={graph}
                graphWidth={graphWidth}
                isWide={isWide}
                onToggle={() => void toggle(commit.hash)}
              />
              {commit.hash === expandedHash && (
                <CommitFiles
                  files={expandedFiles}
                  indent={graphWidth + 28}
                  onOpen={(path) => showCommitDiff(cwd, path, commit.hash).catch(notifyError)}
                />
              )}
            </div>
          ))}
        </ScrollLoader>
      </div>
    </div>
  );
}

function Message({ text }: { text: string }) {
  return <div className="px-3 py-2 text-xs text-white/25">{text}</div>;
}
