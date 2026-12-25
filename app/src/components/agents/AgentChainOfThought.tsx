import { ChevronDown, CircleAlert, CircleCheck, Lightbulb, LoaderCircle, type LucideIcon, Terminal } from "lucide-react";
import { useState } from "react";
import type { ChainNode } from "../../stores/useAgentStore";

const ICONS: Record<ChainNode["type"], LucideIcon> = {
  planning: Lightbulb,
  command: Terminal,
  complete: CircleCheck,
  error: CircleAlert,
};

/** What the agent did, step by step. */
export function AgentChainOfThought({ nodes }: { nodes: ChainNode[] }) {
  return nodes.map((node, index) => <Step key={node.id} node={node} isLast={index === nodes.length - 1} />);
}

function Step({ node, isLast }: { node: ChainNode; isLast: boolean }) {
  const { type, status, label, content } = node;
  const isActive = status === "active";
  const [isOpen, setIsOpen] = useState(isActive);
  const Icon = isActive ? LoaderCircle : ICONS[type];
  const command = node.command !== label && node.command;
  const note = (type !== "complete" || !content) && node.subLabel;
  const hasDetails = Boolean(content || note || command);

  return (
    <div className="text-on-surface-variant/60 text-xs">
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={!hasDetails}
        className="group flex items-center gap-2 max-w-full text-left text-[11px] font-medium text-on-surface-variant/50 transition-colors enabled:cursor-pointer enabled:hover:text-on-surface-variant/70"
      >
        <span className="relative size-4 shrink-0">
          <Icon
            className={`size-4 transition-opacity ${isActive ? "animate-spin" : ""} ${hasDetails ? "group-hover:opacity-0" : ""}`}
          />
          {hasDetails && (
            <ChevronDown
              className={`absolute inset-0 size-4 opacity-0 transition group-hover:opacity-100 ${isOpen ? "rotate-180" : ""}`}
            />
          )}
        </span>
        <span className="min-w-0 break-words">{label}</span>
      </button>

      {isOpen && hasDetails && (
        <div className={`ml-1.75 pl-4 border-l ${isLast ? "border-transparent" : "border-primary/20"}`}>
          {content && (
            <div className="whitespace-pre-wrap break-words text-on-surface-variant/70 leading-relaxed select-text max-h-64 overflow-y-auto pr-1">
              {content}
            </div>
          )}
          {note && <div className="mt-1 text-on-surface-variant/50">{note}</div>}
          {command && (
            <pre className="mt-2 p-2 rounded-sm border border-white/[0.06] bg-[#0D1117] text-[11px] font-mono overflow-x-auto text-on-surface/80 leading-normal select-text">
              {command}
            </pre>
          )}
        </div>
      )}
      {!isLast && <div className="h-4" />}
    </div>
  );
}
