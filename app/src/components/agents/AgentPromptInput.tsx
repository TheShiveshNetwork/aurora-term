import { type KeyboardEvent, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { Plus, ChevronDown, Mic, Paperclip, ArrowUp, Square, X } from "lucide-react";
import { useDismiss } from "../../hooks/useDismiss";
import type { AttachedFile } from "../../lib/agent/prompt";
import { useAIStore } from "../../stores/useAIStore";
import { AutosizeTextarea } from "../ui/AutosizeTextarea";
import { Tooltip } from "../ui/Tooltip";

interface AgentPromptInputProps {
  value: string;
  onValueChange: (val: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
  attachedFiles: AttachedFile[];
  onRemoveFile: (idx: number) => void;
  isListening: boolean;
  toggleListening: () => void;
  onAttachClick?: () => void;
  taRef?: RefObject<HTMLTextAreaElement | null>;
  selectedModel?: string;
  onModelChange?: (model: string) => void;
  /** Aborts an in-flight generation; the input swaps its send button for this. */
  onStop?: () => void;
}

export function AgentPromptInput({
  value,
  onValueChange,
  onSubmit,
  isLoading,
  attachedFiles,
  onRemoveFile,
  isListening,
  toggleListening,
  onAttachClick,
  taRef,
  selectedModel = "",
  onModelChange,
  onStop,
}: AgentPromptInputProps) {
  const activeProvider = useAIStore((s) => s.activeProvider);
  const providers = useAIStore((s) => s.providers);
  const currentProviderConfig = providers[activeProvider];

  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useDismiss(dropdownRef, isOpen, () => setIsOpen(false));

  const availableModels = useMemo(() => {
    if (!currentProviderConfig) return [];
    const { selectedModel: selected, fastModel, balancedModel, powerfulModel } = currentProviderConfig;
    const models = [selected, fastModel, balancedModel, powerfulModel].filter((model) => model !== undefined).filter(Boolean);
    return [...new Set(models)];
  }, [currentProviderConfig]);
  const firstModel = availableModels[0] ?? "";

  useEffect(() => {
    if (firstModel && !availableModels.includes(selectedModel)) onModelChange?.(firstModel);
  }, [firstModel, availableModels, selectedModel, onModelChange]);

  const handleKeyDown = (event: KeyboardEvent) => {
    // Enter also confirms the text of an input method.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onSubmit();
  };

  return (
    <div className="w-full overflow-visible bg-surface-container-low border border-white/[0.08] rounded-md relative p-0 cursor-text shadow-none">
      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 py-2 bg-white/[0.01] border-b border-white/[0.04] items-center">
          {attachedFiles.map((file, idx) => (
            <div key={idx} className="flex items-center gap-1.5 bg-white/[0.05] border border-white/[0.05] rounded-full pl-2.5 pr-1.5 py-1 text-xs text-white/80">
              <Paperclip size={11} className="text-primary/70" />
              <span className="max-w-[150px] truncate">{file.name}</span>
              <button
                onClick={() => onRemoveFile(idx)}
                aria-label={`Remove ${file.name}`}
                className="p-0.5 rounded-full hover:bg-white/10 text-white/40 hover:text-white/80 transition-colors cursor-pointer"
              >
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={`p-2 ${isLoading ? "opacity-60" : ""}`}>
        <AutosizeTextarea
          ref={taRef}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={handleKeyDown}
          maxHeight={200}
          disabled={isLoading}
          placeholder="Ask the developer agent to build, modify, or debug..."
          className="block w-full min-h-[44px] max-h-[200px] p-2.5 bg-transparent border-none outline-none resize-none text-[14px] leading-[1.6] text-white placeholder:text-white/20 overflow-y-auto scrollbar-thin"
        />

        <div className="flex items-center gap-2 justify-between mt-3">
          <div className="flex items-center gap-1.5">
            <Tooltip text="Attach file">
              <button
                onClick={onAttachClick}
                aria-label="Attach file"
                disabled={isLoading}
                className="flex items-center justify-center w-[34px] h-[34px] hover:bg-white/[0.06] border border-transparent hover:border-white/[0.10] rounded-lg text-[rgba(255,255,255,0.55)] cursor-pointer transition-all duration-150 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Plus size={18} />
              </button>
            </Tooltip>

            {availableModels.length > 0 ? (
              <div
                ref={dropdownRef}
                className="relative inline-block text-left"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => setIsOpen(!isOpen)}
                  className="inline-flex items-center gap-1.5 hover:bg-white/[0.06] border border-transparent hover:border-white/[0.10] rounded-lg px-2.5 py-1.5 text-[13px] text-[rgba(255,255,255,0.58)] cursor-pointer font-sans whitespace-nowrap transition-all duration-150"
                >
                  {selectedModel || firstModel} <ChevronDown size={12} />
                </button>

                {isOpen && (
                  <div className="absolute bottom-full left-0 mb-1 w-48 bg-[#0F131A]/60 backdrop-blur-xl backdrop-saturate-150 border border-white/[0.10] rounded-lg shadow-2xl shadow-black/40 p-1.5 z-50 flex flex-col gap-0.5">
                    {availableModels.map((model) => (
                      <button
                        key={model}
                        onClick={() => {
                          onModelChange?.(model);
                          setIsOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 text-[12.5px] rounded-md cursor-pointer transition-colors ${selectedModel === model
                          ? "bg-[rgba(79,140,255,0.12)] text-[#4F8CFF] border border-[rgba(79,140,255,0.20)]"
                          : "text-white/60 hover:text-white/95 border border-transparent hover:border-white/[0.08] hover:bg-white/[0.04]"
                          }`}
                      >
                        {model}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button className="inline-flex items-center gap-1.5 hover:bg-white/[0.06] border border-transparent hover:border-white/[0.10] rounded-lg px-2.5 py-1.5 text-[13px] text-[rgba(255,255,255,0.58)] cursor-pointer font-sans whitespace-nowrap transition-all duration-150">
                No model <ChevronDown size={12} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Tooltip text={isListening ? "Listening... Click to stop" : "Voice Input"}>
              <button
                onClick={toggleListening}
                aria-label={isListening ? "Stop listening" : "Voice input"}
                className={`flex items-center justify-center w-8 h-8 border-none rounded-md cursor-pointer transition-colors duration-150 ${isListening
                  ? "bg-red-500/15 text-red-400 border border-red-500/20"
                  : "bg-transparent text-[rgba(255,255,255,0.32)] hover:text-[rgba(255,255,255,0.65)]"
                  }`}
              >
                <Mic size={14} className={isListening ? "animate-pulse" : ""} />
              </button>
            </Tooltip>

            {isLoading && onStop ? (
              <Tooltip text="Stop generating">
                <button
                  onClick={onStop}
                  aria-label="Stop generating"
                  className="flex items-center justify-center w-9 h-9 bg-white/[0.10] hover:bg-white/[0.16] border-none rounded-lg cursor-pointer shrink-0 transition-all duration-150"
                >
                  <Square size={14} className="fill-white text-white" />
                </button>
              </Tooltip>
            ) : (
              <Tooltip text="Send to Agent">
                <button
                  onClick={onSubmit}
                  aria-label="Send to agent"
                  disabled={!value.trim() || isLoading}
                  className="flex items-center justify-center w-9 h-9 bg-[#4F8CFF] border-none rounded-lg cursor-pointer shrink-0 transition-all duration-150 hover:bg-[#3A7AEE] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ArrowUp size={18} />
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
