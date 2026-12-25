import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { ChangedFile, GitCommit } from "../../lib/ipc";
import { relativeDate } from "../../lib/time";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { FILE_ROW_HEIGHT, ROW_HEIGHT, type CommitGraph } from "./commitGraph";
import { colorOfStatus } from "./fileStatus";

const NEUTRAL = "rgba(232,234,240,0.3)";
const STATUS_ICONS: Record<string, string> = { M: "◆", A: "+", D: "−", R: "→", C: "+" };

interface CommitRowProps {
  commit: GitCommit;
  graph: CommitGraph;
  /** The room that the graph needs to the left of the text. */
  graphWidth: number;
  isWide: boolean;
  onToggle: () => void;
}

export function CommitRow({ commit, graph, graphWidth, isWide, onToggle }: CommitRowProps) {
  const node = graph.nodes.get(commit.hash);
  const branches = node?.branches ?? [];
  const isHead = branches.includes(graph.currentBranch);

  return (
    <div
      className={`flex items-center gap-1 cursor-pointer hover:bg-white/[0.04] ${isWide ? "px-3" : "px-2"} ${
        isHead ? "bg-[rgba(79,140,255,0.04)]" : ""
      }`}
      style={{ height: ROW_HEIGHT }}
      onClick={onToggle}
    >
      <div className="shrink-0" style={{ width: graphWidth }} />
      <span className="font-mono truncate flex-1 min-w-0 text-[11px]" style={{ color: node?.color ?? NEUTRAL }}>
        {commit.message}
      </span>
      {branches.length > 0 && (
        <span className="flex items-center gap-0.5 shrink-0 max-w-[40%] overflow-hidden">
          {branches.map((name) => {
            const color = graph.branchColors.get(name) ?? NEUTRAL;
            return (
              <span
                key={name}
                className="font-mono truncate px-1 rounded-sm text-[9px] leading-[15px]"
                style={{ background: `${color}18`, color, border: `1px solid ${color}28` }}
              >
                {name === graph.currentBranch ? `★ ${name}` : name}
              </span>
            );
          })}
        </span>
      )}
      {isWide && (
        <>
          <span className="w-24 shrink-0 truncate hidden md:inline text-[10px] text-white/35">{commit.author}</span>
          <CommitHash hash={commit.hash} />
        </>
      )}
      <span className={`shrink-0 font-mono text-[9px] text-white/20 ${isWide ? "w-16 text-right" : ""}`}>
        {relativeDate(commit.date)}
      </span>
    </div>
  );
}

function CommitHash({ hash }: { hash: string }) {
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    await navigator.clipboard.writeText(hash);
    setIsCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setIsCopied(false), 1500);
  };

  return (
    <span
      className="w-20 shrink-0 font-mono flex items-center gap-1 text-[9px] text-white/25"
      title="Click to copy full hash"
      onClick={(event) => {
        event.stopPropagation();
        copy().catch(console.error);
      }}
    >
      {isCopied ? <Check size={10} color="#50E3C2" /> : <Copy size={10} />}
      {hash.slice(0, 7)}
    </span>
  );
}

interface CommitFilesProps {
  /** `undefined` while they are loading. */
  files: ChangedFile[] | undefined;
  indent: number;
  onOpen: (path: string) => void;
}

export function CommitFiles({ files, indent, onOpen }: CommitFilesProps) {
  const rowStyle = { height: FILE_ROW_HEIGHT, paddingLeft: indent, paddingRight: 8 };
  if (!files?.length) {
    return (
      <div className="flex items-center text-[10px] text-white/20" style={rowStyle}>
        {files ? "No files changed" : <LoadingSpinner size={9} text="Loading…" inline />}
      </div>
    );
  }
  return files.map(({ status, file_path }) => (
    <div
      key={file_path}
      className="flex items-center gap-1.5 cursor-pointer hover:bg-white/[0.03]"
      style={rowStyle}
      onClick={() => onOpen(file_path)}
    >
      <span className="font-mono shrink-0 text-[9px] w-2.5 text-center" style={{ color: colorOfStatus(status) }}>
        {STATUS_ICONS[status] ?? "?"}
      </span>
      <span className="truncate text-[10px] text-white/40">{file_path}</span>
    </div>
  ));
}
