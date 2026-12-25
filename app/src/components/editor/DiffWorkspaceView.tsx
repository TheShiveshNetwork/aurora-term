import type { Tab } from "@aurora/types";
import { Check, X } from "lucide-react";
import { approvePending, declinePending } from "../../lib/agent/run";
import { notifyError } from "../../lib/notify";
import { baseName } from "../../lib/paths";
import { DiffEditor } from "./DiffEditor";

interface DiffWorkspaceViewProps {
  tab: Tab;
  onOpenFile: (filePath: string) => void;
}

/** A file before and after a commit, or a change that the agent proposes. */
export function DiffWorkspaceView({ tab, onOpenFile }: DiffWorkspaceViewProps) {
  const { filePath = "", diffOldContent = "", diffNewContent = "", diffCommitHash = "", agentSessionId } = tab;
  const fileName = baseName(filePath);
  const commit = diffCommitHash.slice(0, 7);

  return (
    <div className="flex flex-col w-full h-full overflow-hidden">
      {agentSessionId && (
        <div className="flex items-center justify-between px-4 py-2 shrink-0 select-none bg-[rgba(30,50,100,0.30)] border-b border-[rgba(60,100,200,0.20)]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[11px] text-blue-400 tracking-wider">AGENT PROPOSED CHANGE</span>
            <span className="font-mono text-xs text-white/60">{filePath}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void approvePending(agentSessionId).catch(notifyError)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold text-white cursor-pointer transition-all bg-[rgba(37,99,235,0.80)] hover:opacity-85"
            >
              <Check size={11} /> Accept Change
            </button>
            <button
              onClick={() => void declinePending(agentSessionId).catch(notifyError)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold text-white/70 cursor-pointer transition-all border border-white/10 bg-white/[0.04] hover:bg-white/[0.09]"
            >
              <X size={11} /> Reject
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0">
        <DiffEditor
          filePath={filePath}
          oldContent={diffOldContent}
          newContent={diffNewContent}
          oldLabel={agentSessionId ? `Original - ${fileName}` : `${commit}~1 - ${fileName}`}
          newLabel={agentSessionId ? `Agent Draft - ${fileName}` : `${commit} - ${fileName}`}
          commitHash={diffCommitHash || undefined}
          onOpenFile={onOpenFile}
        />
      </div>
    </div>
  );
}
