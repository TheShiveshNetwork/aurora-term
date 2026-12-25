import { useMemo, useState } from "react";
import { ChevronDown, PanelLeft, PanelLeftClose, Paperclip } from "lucide-react";
import { StickToBottom } from "use-stick-to-bottom";
import { AgentLeftPanel } from "../components/agents/AgentLeftPanel";
import { AgentTurnMessage } from "../components/agents/AgentMessages";
import { AgentPromptInput } from "../components/agents/AgentPromptInput";
import { PendingApproval } from "../components/agents/PendingApproval";
import { SessionTitleInput } from "../components/agents/SessionTitleInput";
import { ScrollToBottomButton } from "../components/chat/ScrollToBottomButton";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { MenuView, MenuViewItem } from "../components/ui/MenuView";
import { useAttachedFiles } from "../hooks/useAttachedFiles";
import { useDroppedFiles } from "../hooks/useDroppedFiles";
import { useVoiceInput } from "../hooks/useVoiceInput";
import { sendPrompt } from "../lib/agent/prompt";
import { revertTurn } from "../lib/agent/revert";
import { forgetAgentSession, retryTask, stopRun, submitAnswer } from "../lib/agent/run";
import { agentSessionRepository } from "../lib/agent/sessions";
import { UNTITLED_SESSION } from "../lib/agent/sessionTitle";
import { groupTurns } from "../lib/agent/turns";
import { system } from "../lib/ipc";
import { notifyError } from "../lib/notify";
import { DEFAULT_SESSION_STATE, isRunActive, useAgentStore } from "../stores/useAgentStore";
import { useAppShellStore } from "../stores/useAppShellStore";
import { AgentHeroView } from "./AgentHeroView";

function renameSession(id: string, title: string) {
  useAgentStore.getState().renameAgentSession(id, title);
  agentSessionRepository.rename(id, title).catch(notifyError);
}

function deleteSession(id: string) {
  forgetAgentSession(id);
  agentSessionRepository.remove(id).catch(notifyError);
  system.agentClearThread(id).catch((error) => console.warn("Failed to clear the thread of the agent:", error));
}

export function AgentView() {
  const sessionId = useAgentStore((state) => state.activeAgentSessionId);
  const session = useAgentStore((state) => (sessionId ? state.sessions[sessionId] : undefined)) ?? DEFAULT_SESSION_STATE;
  const setActiveSessionId = useAgentStore((state) => state.setActiveAgentSessionId);
  const { chatHistory, chainNodes, pendingToolCall, status } = session;

  const [input, setInput] = useState("");
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // The choice for a session that does not exist before its first message.
  const [nextModel, setNextModel] = useState("");
  const attached = useAttachedFiles();
  const isShown = useAppShellStore((state) => state.viewMode === "agent");
  const isDraggingFiles = useDroppedFiles(isShown, attached.add);
  const { isListening, toggleListening } = useVoiceInput({
    onTranscript: setInput,
    getCurrentValue: () => input,
  });

  const turns = useMemo(() => groupTurns(chatHistory), [chatHistory]);
  const isRunning = isRunActive(status);
  const isAsking = status === "paused" && pendingToolCall?.name === "ask_user";
  const selectedModel = session.model || nextModel;
  const pendingDeleteTitle = useAgentStore((state) => pendingDeleteId && state.sessions[pendingDeleteId]?.title);

  const changeModel = (model: string) => {
    if (sessionId) useAgentStore.getState().setAgentModel(sessionId, model);
    else setNextModel(model);
  };

  const send = () => {
    const text = input.trim();
    if (!text || (isRunning && !isAsking)) return;
    setInput("");
    if (isAsking && sessionId) {
      void submitAnswer(sessionId, text);
      return;
    }
    const files = attached.files;
    attached.clear();
    void sendPrompt(text, files, {
      sessionId,
      createSession: () => useAgentStore.getState().createAgentSession(),
      agentType: "developer",
      model: selectedModel || undefined,
    });
  };

  const promptInput = {
    value: input,
    onValueChange: setInput,
    onSubmit: send,
    isLoading: isRunning && !isAsking,
    onStop: () => sessionId && stopRun(sessionId),
    attachedFiles: attached.files,
    onRemoveFile: attached.remove,
    onAttachClick: attached.pick,
    isListening,
    toggleListening,
    selectedModel,
    onModelChange: changeModel,
  };

  return (
    <>
      {isDraggingFiles && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm animate-in fade-in-0 duration-150">
          <div className="border border-outline bg-surface-container-high/90 p-8 rounded-2xl flex flex-col items-center gap-3 max-w-sm text-center shadow-2xl">
            <Paperclip className="h-8 w-8 text-primary animate-pulse" />
            <h3 className="font-semibold text-sm text-on-surface">Add files to Agent Context</h3>
            <p className="text-xs text-on-surface-variant/70">
              Release your mouse button to attach files to your next message.
            </p>
          </div>
        </div>
      )}

      <div className="flex h-full w-full bg-background overflow-hidden relative">
        {leftPanelOpen && (
          <AgentLeftPanel
            activeSessionId={sessionId}
            onOpen={setActiveSessionId}
            onRename={renameSession}
            onDelete={setPendingDeleteId}
          />
        )}

        <div className="flex-1 min-w-0 flex flex-col h-full bg-background relative overflow-hidden">
          {!sessionId || turns.length === 0 ? (
            <AgentHeroView promptInput={promptInput} />
          ) : (
            <>
              <SessionHeader
                key={sessionId}
                title={session.title || UNTITLED_SESSION}
                leftPanelOpen={leftPanelOpen}
                onToggleLeftPanel={() => setLeftPanelOpen(!leftPanelOpen)}
                onNewSession={() => setActiveSessionId(null)}
                onRename={(title) => renameSession(sessionId, title)}
              />
              <StickToBottom className="flex-1 min-h-0 relative" resize="smooth" initial="instant" role="log">
                <StickToBottom.Content className="flex flex-col max-w-[900px] w-full mx-auto px-5 py-6 space-y-6">
                  {turns.map((turn, index) => {
                    const { user } = turn;
                    const isLast = index === turns.length - 1;
                    return (
                      <AgentTurnMessage
                        key={user?.id ?? turn.assistant?.id}
                        turn={turn}
                        runningNodes={isLast && isRunning ? chainNodes : undefined}
                        variant="full"
                        onRetry={isLast ? () => retryTask(sessionId) : undefined}
                        onRevert={user && !isRunning ? () => revertTurn(sessionId, user.id) : undefined}
                      />
                    );
                  })}
                </StickToBottom.Content>
                <ScrollToBottomButton />
              </StickToBottom>

              <div className="shrink-0 pb-3 px-5 w-full">
                <div className="max-w-[900px] mx-auto w-full flex flex-col overflow-visible">
                  <PendingApproval sessionId={sessionId} className="mb-3" />
                  <AgentPromptInput {...promptInput} />
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Delete session?"
        description={`"${pendingDeleteTitle || UNTITLED_SESSION}" and its entire transcript will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          if (pendingDeleteId) deleteSession(pendingDeleteId);
          setPendingDeleteId(null);
        }}
        onCancel={() => setPendingDeleteId(null)}
      />
    </>
  );
}

interface SessionHeaderProps {
  title: string;
  leftPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  onNewSession: () => void;
  onRename: (title: string) => void;
}

function SessionHeader({ title, leftPanelOpen, onToggleLeftPanel, onNewSession, onRename }: SessionHeaderProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex items-center justify-between px-4 h-13 shrink-0 bg-transparent select-none border-b border-white/[0.04]">
      <button
        onClick={onToggleLeftPanel}
        className="p-1.5 rounded-[8px] hover:bg-white/5 text-white/60 hover:text-white transition-colors cursor-pointer"
        title={leftPanelOpen ? "Hide sidebar" : "Show sidebar"}
      >
        {leftPanelOpen ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}
      </button>

      {isEditing ? (
        <SessionTitleInput
          title={title}
          onRename={onRename}
          onDone={() => setIsEditing(false)}
          className="px-2.5 w-48 text-center"
        />
      ) : (
        <div className="relative">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[10px] hover:bg-white/5 transition-colors cursor-pointer text-xs font-semibold text-on-surface border-none bg-transparent"
            title="Session Actions"
          >
            <span>{title}</span>
            <ChevronDown size={12} className="text-white/40" />
          </button>
          <MenuView
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            className="absolute left-1/2 -translate-x-1/2 mt-1.5 w-40 z-[999]"
          >
            <MenuViewItem onClick={onNewSession}>New Session</MenuViewItem>
            <MenuViewItem
              onClick={() => {
                setMenuOpen(false);
                setIsEditing(true);
              }}
            >
              Rename Session
            </MenuViewItem>
          </MenuView>
        </div>
      )}

      <div className="w-8" />
    </div>
  );
}
