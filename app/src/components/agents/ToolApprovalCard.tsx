import { type CSSProperties, useEffect, useState } from "react";
import {
  Terminal,
  Play,
  X,
  HelpCircle,
  Send,
  FileText,
  FilePlus2,
  FilePen,
} from "lucide-react";
import { readIfPresent } from "../../lib/agent/diffs";
import { resolveAgentPath } from "../../lib/agent/paths";
import type { AgentToolArgs } from "../../lib/ipc";

type ApprovalKind = "command" | "file" | "question";

type ToolApprovalCardProps = {
  onApprove: () => void;
  onSkip: () => void;
  className?: string;
} & (
  | { kind: "command"; command: string; explanation: string }
  | { kind: "file"; toolName: string; args: AgentToolArgs; workspace: string }
  | { kind: "question"; question: string; onAnswer: (answer: string) => void }
);

const shell =
  "rounded-[14px] overflow-hidden animate-fadeIn flex flex-col max-h-[320px] shrink-0";

const cardBg: Record<ApprovalKind, CSSProperties> = {
  command: {
    background: "rgba(15,19,26,0.95)",
    boxShadow: "0 4px 24px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,200,60,0.08)",
  },
  file: {
    background: "rgba(15,19,26,0.95)",
    boxShadow: "0 4px 24px rgba(0,0,0,0.35), 0 0 0 1px rgba(120,180,255,0.10)",
  },
  question: {
    background: "rgba(15,19,26,0.95)",
    boxShadow: "0 4px 24px rgba(0,0,0,0.35), 0 0 0 1px rgba(96,165,250,0.10)",
  },
};

const skipClass =
  "flex items-center justify-center gap-1.5 text-[11px] font-bold py-2 px-3 rounded-[9px] transition-all cursor-pointer bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] text-[rgba(232,234,240,0.50)] hover:text-[rgba(232,234,240,0.80)]";

export function ToolApprovalCard(props: ToolApprovalCardProps) {
  if (props.kind === "question") return <QuestionCard {...props} />;
  const { kind, onApprove, onSkip, className = "" } = props;
  const toolName = props.kind === "file" ? props.toolName : undefined;

  const isPatch = toolName === "patch_file";
  const title = kind === "command" ? "Awaiting Approval" : `Awaiting Approval · ${isPatch ? "File Patch" : "File Write"}`;
  const FileIcon = isPatch ? FilePen : FilePlus2;

  return (
    <div className={`${shell} ${className}`} style={cardBg[kind]}>
      <div className="flex items-center gap-2 px-3 py-2 shrink-0 border-b border-white/[0.04]">
        {kind === "command" ? (
          <Terminal size={12} className="text-amber-400/90 shrink-0" />
        ) : (
          <FileIcon size={12} className="text-sky-400/90 shrink-0" />
        )}
        <span
          className={`text-[11px] font-bold tracking-wider ${kind === "command" ? "text-amber-400/90" : "text-sky-400/90"}`}
        >
          {title}
        </span>
      </div>

      <div className="px-3 py-2 flex-1 min-h-0 overflow-y-auto scrollbar-thin select-text space-y-2">
        {props.kind === "command" ? (
          <>
            {props.explanation && <Explanation text={props.explanation} />}
            <CodeBlock text={props.command} />
          </>
        ) : (
          <FileChange toolName={props.toolName} args={props.args} workspace={props.workspace} />
        )}
      </div>

      <div className="flex items-center gap-2 px-3 py-2.5 shrink-0 border-t border-white/[0.04] bg-[#0F131A]">
        <button
          onClick={onSkip}
          className={`flex-1 ${skipClass}`}
          title={kind === "file" ? "Reject this file change" : "Skip this command"}
        >
          <X size={12} />
          {kind === "file" ? "Reject" : "Skip"}
        </button>
        <button
          onClick={onApprove}
          className={`flex-1 flex items-center justify-center gap-1 text-[11px] font-bold py-2 rounded-[9px] transition-all cursor-pointer shadow-md text-black ${
            kind === "command" ? "bg-amber-400/80 hover:bg-amber-400" : "bg-sky-400/80 hover:bg-sky-400"
          }`}
        >
          <Play size={10} fill="currentColor" />
          {kind === "file" ? "Approve & Apply" : "Approve & Run"}
        </button>
      </div>
    </div>
  );
}

function Explanation({ text }: { text: string }) {
  return <p className="text-[11px] text-on-surface/60 leading-relaxed">{text}</p>;
}

function CodeBlock({ title, text, className = "text-[rgba(180,220,255,0.95)]" }: { title?: string; text: string; className?: string }) {
  return (
    <div>
      {title && (
        <div className="text-[10px] font-semibold uppercase tracking-wider text-white/35 mb-1">{title}</div>
      )}
      <pre
        className={`font-mono text-[12px] leading-relaxed break-all select-text whitespace-pre-wrap rounded-lg p-2.5 max-h-44 overflow-auto scrollbar-thin bg-white/[0.04] border border-white/[0.07] ${className}`}
      >
        <code>{text}</code>
      </pre>
    </div>
  );
}

interface FileChangeProps {
  toolName: string;
  args: AgentToolArgs;
  workspace: string;
}

function FileChange({ toolName, args, workspace }: FileChangeProps) {
  const path = resolveAgentPath(args.path ?? "", workspace);
  const [currentContent, setCurrentContent] = useState<string | null>(null);

  useEffect(() => {
    setCurrentContent(null);
    if (toolName !== "write_file" || !path) return;
    let cancelled = false;
    readIfPresent(path)
      .then((content) => {
        if (!cancelled) setCurrentContent(content);
      })
      .catch((error) => console.warn(`Failed to read ${path}:`, error));
    return () => {
      cancelled = true;
    };
  }, [toolName, path]);

  return (
    <>
      {args.explanation && <Explanation text={args.explanation} />}
      <div className="flex items-center gap-1.5 min-w-0">
        <FileText size={11} className="text-sky-400/70 shrink-0" />
        <span className="text-[11px] font-mono text-on-surface/70 truncate" title={path}>
          {args.path || "(unknown path)"}
        </span>
      </div>
      {toolName === "patch_file" ? (
        <>
          <CodeBlock title="Search" text={args.search ?? ""} className="text-[rgba(255,180,180,0.95)]" />
          <CodeBlock title="Replace" text={args.replace ?? ""} />
        </>
      ) : (
        <>
          {currentContent !== null && (
            <CodeBlock title="Current file" text={currentContent} className="text-[rgba(200,200,210,0.80)]" />
          )}
          <CodeBlock
            title={currentContent !== null ? "Proposed change" : "New file content"}
            text={args.content ?? ""}
          />
        </>
      )}
    </>
  );
}

interface QuestionCardProps {
  question: string;
  onAnswer: (answer: string) => void;
  onSkip: () => void;
  className?: string;
}

function QuestionCard({ question, onAnswer, onSkip, className = "" }: QuestionCardProps) {
  const [answer, setAnswer] = useState("");
  const submit = () => {
    if (answer.trim()) onAnswer(answer.trim());
  };

  return (
    <div className={`${shell} ${className}`} style={cardBg.question}>
      <div className="flex items-center gap-2 px-3 py-2 shrink-0 border-b border-white/[0.04]">
        <HelpCircle size={12} className="text-blue-400/90 shrink-0" />
        <span className="text-[11px] font-bold tracking-wider text-blue-400/90">Clarifying Question</span>
      </div>
      <div className="px-3 py-2 flex-1 min-h-0 overflow-y-auto scrollbar-thin select-text">
        <p className="text-[11px] text-on-surface/70 leading-relaxed whitespace-pre-wrap break-words">{question}</p>
      </div>
      <div className="flex items-center gap-2 px-3 py-2.5 shrink-0 border-t border-white/[0.04] bg-[#0F131A]">
        <input
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
            if (event.key === "Escape") setAnswer("");
          }}
          placeholder="Type your answer…"
          autoFocus
          className="flex-1 min-w-0 text-[11px] px-3 py-2 rounded-[9px] outline-none placeholder:text-white/25 bg-white/[0.04] border border-white/[0.09] text-[rgba(232,234,240,0.90)]"
        />
        <button onClick={onSkip} className={skipClass} title="Skip this question">
          <X size={12} />
          Skip
        </button>
        <button
          onClick={submit}
          disabled={!answer.trim()}
          className="flex items-center justify-center gap-1.5 text-[11px] font-bold py-2 px-3 rounded-[9px] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-md bg-blue-500/90 hover:bg-blue-400 text-white"
        >
          <Send size={10} />
          Send
        </button>
      </div>
    </div>
  );
}
