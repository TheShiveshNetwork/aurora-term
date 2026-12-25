import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, RotateCw, Undo2 } from "lucide-react";
import { useCopyWithFeedback } from "../../hooks/useCopyWithFeedback";
import type { Turn } from "../../lib/agent/turns";
import { formatDuration } from "../../lib/time";
import type { ChainNode, ChatMessage } from "../../stores/useAgentStore";
import { Markdown } from "../chat/Markdown";
import { TextShimmer } from "../chat/TextShimmer";
import { AgentChainOfThought } from "./AgentChainOfThought";

function CopyButton({ content, title }: { content: string; title: string }) {
  const { copied, handleCopy } = useCopyWithFeedback();
  return (
    <button
      onClick={() => handleCopy(content)}
      className="p-1 rounded-md hover:bg-white/[0.08] text-on-surface-variant/50 hover:text-on-surface/80 transition-colors cursor-pointer"
      title={title}
    >
      {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
    </button>
  );
}

function SproutFarmingIcon() {
  return (
    <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
      {/* floating particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <span className="absolute w-[2px] h-[2px] bg-amber-400 rounded-full left-[18%] bottom-[28%] animate-[floatUp_1.6s_ease-out_infinite]" />
        <span className="absolute w-[2.5px] h-[2.5px] bg-amber-300 rounded-full left-[72%] bottom-[18%] animate-[floatUp_2.1s_ease-out_infinite_0.4s]" />
        <span className="absolute w-[1.5px] h-[1.5px] bg-amber-400 rounded-full left-[48%] bottom-[38%] animate-[floatUp_1.9s_ease-out_infinite_0.9s]" />
        <span className="absolute w-[2px] h-[2px] bg-amber-300 rounded-full left-[35%] bottom-[15%] animate-[floatUp_1.7s_ease-out_infinite_1.3s]" />
      </div>

      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-4 h-4 text-amber-400 origin-bottom animate-[sway_2.5s_ease-in-out_infinite]"
      >
        {/* ground line */}
        <path d="M4 20h16" className="opacity-40" strokeWidth="2" />

        {/* stem, gently curved, with a subtle grow pulse */}
        <path
          d="M12 20V9c0-1 .4-1.8 1.2-2.6"
          className="origin-bottom animate-[grow_2.5s_ease-in-out_infinite]"
        />

        {/* left leaf (teardrop shape) */}
        <path
          d="M12 13c-3.5.2-5.5-1.6-6-4.5 3.6-.7 6.2 1 6.6 3.8.1.4.1.5-.6.7Z"
          fill="currentColor"
          fillOpacity="0.25"
          strokeWidth="1.5"
        />

        {/* right leaf, higher up, mirrored */}
        <path
          d="M13.4 9.4c3.3-1 5.7.2 6.6 3-3.3 1.4-6.2.2-7-2.4-.1-.4-.1-.5.4-.6Z"
          fill="currentColor"
          fillOpacity="0.25"
          strokeWidth="1.5"
        />

        {/* sprout tip */}
        <path
          d="M13.2 6.4c.3-1.4 1.4-2.3 2.8-2.4-.1 1.5-1 2.6-2.5 2.9-.3.1-.4 0-.3-.5Z"
          fill="currentColor"
          fillOpacity="0.35"
          strokeWidth="1.4"
        />
      </svg>
    </div>
  );
}

interface UserMessageProps {
  content: string;
  variant: "overlay" | "full";
  /** Undoes the turn. Missing while that is not possible. */
  onRevert?: () => Promise<void>;
}

function UserMessage({ content, variant, onRevert }: UserMessageProps) {
  const [isReverting, setIsReverting] = useState(false);
  const revert = () => {
    setIsReverting(true);
    onRevert?.().finally(() => setIsReverting(false));
  };

  return (
    <div
      className={`flex flex-col items-end min-w-0 group ${variant === "overlay" ? "max-w-full" : "max-w-[70%]"}`}
    >
      <div
        className={`max-w-full rounded-md px-4 py-3 leading-relaxed break-words whitespace-pre-wrap select-text bg-[#1A2230] text-on-surface border border-white/[0.08] ${
          variant === "overlay" ? "text-[13px] font-medium" : "text-[14px]"
        }`}
      >
        {content}
      </div>
      {/* Below the message and without a height until it is needed. */}
      <div className="grid grid-rows-[0fr] group-hover:grid-rows-[1fr] focus-within:grid-rows-[1fr] transition-[grid-template-rows] duration-150">
        <div className="overflow-hidden">
          <div className="flex items-center justify-end gap-0.5 mt-1">
            <CopyButton content={content} title="Copy message" />
            {onRevert && (
              <button
                onClick={revert}
                disabled={isReverting}
                className="p-1 rounded-md hover:bg-white/[0.08] text-on-surface-variant/50 hover:text-on-surface/80 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                title={isReverting ? "Reverting…" : "Undo this message and its file changes"}
              >
                {isReverting ? <RotateCw size={12} className="animate-spin" /> : <Undo2 size={12} />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** What the agent did for an answer: in progress, or how long it took. */
function RunDetails({ nodes, isRunning, durationMs }: { nodes: ChainNode[]; isRunning: boolean; durationMs: number }) {
  const [open, setOpen] = useState(isRunning);
  useEffect(() => setOpen(isRunning), [isRunning]);
  if (!isRunning && nodes.length === 0 && durationMs === 0) return null;

  return (
    <div className="space-y-1.5 mt-1">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-on-surface-variant/70 hover:text-on-surface-variant transition-colors"
      >
        {isRunning ? (
          <>
            <SproutFarmingIcon />
            <TextShimmer className="text-[11px] font-semibold !bg-[linear-gradient(to_right,rgba(251,191,36,0.4)_47%,rgba(251,191,36,0.9)_50%,rgba(251,191,36,0.4)_53%)] !bg-clip-text">
              Farming…
            </TextShimmer>
          </>
        ) : (
          <span className="font-medium">{durationMs > 0 ? `Worked for ${formatDuration(durationMs)}` : "Steps"}</span>
        )}
        {nodes.length > 0 && (
          <ChevronRight size={11} className={`transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
        )}
      </button>

      {open && nodes.length > 0 && (
        <div className="py-2 space-y-3 border-l border-outline-variant/15 ml-3 text-[11px] text-on-surface-variant/80 leading-normal animate-fadeIn">
          <AgentChainOfThought nodes={nodes} />
        </div>
      )}
    </div>
  );
}

function Answer({ message, onRetry }: { message: ChatMessage; onRetry?: () => void }) {
  return (
    <div className="space-y-2 mt-1">
      <div
        className={`w-full min-w-0 text-[12.5px] leading-relaxed break-words select-text ${
          message.isError ? "text-red-400" : "text-on-surface/90"
        }`}
      >
        <Markdown text={message.content} className="prose prose-sm max-w-none" />
      </div>
      <div className="flex items-center justify-end">
        <CopyButton content={message.content} title="Copy response" />
      </div>
      {message.isError && onRetry && (
        <button
          onClick={onRetry}
          className="w-full flex items-center justify-center gap-1.5 text-[10px] font-bold py-1.5 px-3 rounded-[10px] transition-all cursor-pointer text-[#4F8CFF] bg-[rgba(79,140,255,0.10)] hover:bg-[rgba(79,140,255,0.16)] border border-[rgba(79,140,255,0.20)]"
        >
          <RotateCw size={11} />
          Retry
        </button>
      )}
    </div>
  );
}

interface AgentTurnMessageProps {
  turn: Turn;
  /** The steps so far, for the turn that is in progress. */
  runningNodes?: ChainNode[];
  variant: "overlay" | "full";
  onRetry?: () => void;
  onRevert?: () => Promise<void>;
}

/** A message of the user with the answer of the agent. */
export function AgentTurnMessage({ turn, runningNodes, variant, onRetry, onRevert }: AgentTurnMessageProps) {
  const { user, assistant } = turn;
  return (
    <div className="flex flex-col">
      {user && (
        <div className={variant === "overlay" ? "sticky top-0 z-10 flex justify-end pb-2" : "flex justify-end pb-1"}>
          <UserMessage content={user.content} variant={variant} onRevert={onRevert} />
        </div>
      )}
      <div className="flex flex-col gap-2 pb-4">
        <RunDetails
          nodes={runningNodes ?? assistant?.chainNodes ?? []}
          isRunning={runningNodes !== undefined}
          durationMs={assistant?.durationMs ?? 0}
        />
        {assistant && <Answer message={assistant} onRetry={onRetry} />}
      </div>
    </div>
  );
}
