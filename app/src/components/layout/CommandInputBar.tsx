import { ArrowUp, FolderOpen, Mic, Plus, Square, X } from "lucide-react";
import { type MouseEvent, type ReactNode, type SubmitEvent, useState } from "react";
import type { Tab } from "@aurora/types";
import { useAttachedFiles } from "../../hooks/useAttachedFiles";
import { useCommandBar } from "../../hooks/useCommandBar";
import { useVoiceInput } from "../../hooks/useVoiceInput";
import { baseName } from "../../lib/paths";
import { closeAllPopups } from "../../lib/popups";
import { interruptCommand } from "../../lib/terminal/commands";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { GhostInput } from "../terminal/GhostInput";

/** The only thing that can be sent while the agent works. */
const SIDE_QUESTION = /^\s*\/btw\b/i;

function openContextMenu(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
  closeAllPopups();
  useAppShellStore.getState().setContextMenu({ x: event.clientX, y: event.clientY, source: "input" });
}

/** Takes commands and prompts below a terminal, and only prompts for the agent below a file. */
export function CommandInputBar({ tab }: { tab: Tab }) {
  const bar = useCommandBar(tab);
  const attachments = useAttachedFiles();
  const [slashOpen, setSlashOpen] = useState(false);
  const { isListening, toggleListening } = useVoiceInput({
    onTranscript: bar.setValue,
    getCurrentValue: () => bar.value,
  });
  const isPrompt = tab.type !== "terminal";

  const submit = async (toAgent: boolean) => {
    if (bar.isAgentRunning && !SIDE_QUESTION.test(bar.value)) return;
    const { files } = attachments;
    attachments.clear();
    if (!(await bar.submit(files, toAgent))) attachments.restore(files);
  };

  return (
    <div
      className={isPrompt ? "absolute bottom-3 left-3 right-3 z-20" : "px-3 pb-3 w-full"}
      onContextMenu={openContextMenu}
    >
      <div
        className={`warp-input-glow flex flex-col transition-none overflow-hidden border border-white/10 ${
          isPrompt
            ? "backdrop-blur-xl bg-[rgba(10,13,20,0.65)] shadow-[0_8px_12px_rgba(0,0,0,0.25)]"
            : "bg-[rgb(23,26,33)] shadow-[0_4px_24px_rgba(0,0,0,0.15)]"
        } ${slashOpen ? "border-t-transparent rounded-b-[10px]" : "rounded-[10px]"}`}
      >
        {!isPrompt && (
          <div className="flex items-center gap-1.5 px-4 py-1.5 min-h-7 select-none border-b border-white/5 text-[10px] text-[rgba(232,234,240,0.3)]">
            <FolderOpen size={10} className="shrink-0" />
            <span className="truncate">{baseName(bar.cwd)}</span>
          </div>
        )}

        {attachments.files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-2">
            {attachments.files.map((file, index) => (
              <div
                key={file.path}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-sm text-[10px] bg-white/[0.03] border border-white/[0.08] text-[rgba(232,234,240,0.85)]"
              >
                <span className="truncate max-w-[150px] font-sans">{file.name}</span>
                <button
                  type="button"
                  onClick={() => attachments.remove(index)}
                  aria-label={`Remove ${file.name}`}
                  className="text-white/40 hover:text-white/80 cursor-pointer transition-colors"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-start">
          <GhostInput
            sessionId={tab.id}
            value={bar.value}
            onChange={bar.setValue}
            onSubmit={(event: SubmitEvent) => {
              event.preventDefault();
              void submit(false);
            }}
            history={bar.history}
            cwd={bar.cwd}
            placeholder="Type a command or describe a goal…"
            className="flex-1"
            variant={isPrompt ? "prompt" : "command"}
            onSlashOpenChange={setSlashOpen}
          />
          <div className="flex items-center gap-1.5 pr-3 py-3 self-end">
            <BarButton onClick={attachments.pick} title="Attach File">
              <Plus size={14} />
            </BarButton>
            <BarButton
              onClick={toggleListening}
              title={isListening ? "Listening... Click to stop" : "Voice Input"}
              active={isListening}
            >
              {isListening ? <X size={14} /> : <Mic size={14} />}
            </BarButton>
            {bar.isCommandRunning && (
              <button
                type="button"
                onClick={() => interruptCommand(tab.id)}
                title="Stop Command"
                className="flex items-center justify-center w-8 h-8 bg-red-500/70 rounded-sm cursor-pointer shrink-0 transition-all duration-150 hover:bg-red-500/90"
              >
                <Square size={14} className="text-white" />
              </button>
            )}
            <button
              type="button"
              onClick={() => (bar.isAgentRunning ? bar.stopAgent() : void submit(true))}
              disabled={!bar.isAgentRunning && !bar.value.trim() && attachments.files.length === 0}
              className="flex items-center justify-center w-8 h-8 bg-[#4553d4] rounded-sm cursor-pointer shrink-0 transition-all duration-150 hover:bg-[#5f6df0] disabled:opacity-50 disabled:cursor-not-allowed"
              title={bar.isAgentRunning ? "Stop AI Response" : isPrompt ? "Send Prompt" : "Send to AI"}
            >
              {bar.isAgentRunning ? (
                <Square size={14} className="text-white" />
              ) : (
                <ArrowUp size={14} className="text-white" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface BarButtonProps {
  children: ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
}

function BarButton({ children, onClick, title, active = false }: BarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`w-8 h-8 flex items-center justify-center rounded-sm transition-all cursor-pointer hover:bg-[#4f8dff2f] hover:text-[#4F8CFF] ${
        active ? "text-[#4F8CFF] bg-[#4f8dff18] border border-[#4F8CFF]" : "text-[rgba(232,234,240,0.35)]"
      }`}
    >
      {children}
    </button>
  );
}
