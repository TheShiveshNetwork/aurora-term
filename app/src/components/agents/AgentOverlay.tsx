import { StickToBottom } from "use-stick-to-bottom";
import { useMemo } from "react";
import { RotateCw } from "lucide-react";
import { clearTask, retryTask } from "../../lib/agent/run";
import { groupTurns } from "../../lib/agent/turns";
import { DEFAULT_SESSION_STATE, isRunActive, useAgentStore } from "../../stores/useAgentStore";
import { AgentTurnMessage } from "./AgentMessages";
import { PanelHeader } from "./PanelHeader";
import { PendingApproval } from "./PendingApproval";
import { ProviderSetupPrompt, useHasApiKeyConfigured } from "./ProviderSetupPrompt";

function EmptyChat() {
  const hasApiKey = useHasApiKeyConfigured();
  if (!hasApiKey) return <ProviderSetupPrompt compact />;
  return (
    <div className="flex flex-col items-center justify-center h-full py-12 text-center animate-fadeIn">
      <p className="text-xs font-semibold text-white/50">Nothing to show yet</p>
      <p className="text-xs mt-0.5 text-white/20">Run a command or describe a goal</p>
    </div>
  );
}

/** The chat with the agent of a terminal or a file. */
export function AgentOverlay({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const session = useAgentStore((state) => (sessionId ? state.sessions[sessionId] : undefined)) ?? DEFAULT_SESSION_STATE;
  const { chatHistory, chainNodes, status } = session;
  const turns = useMemo(() => groupTurns(chatHistory), [chatHistory]);
  const isRunning = isRunActive(status);

  return (
    <div className="flex flex-col h-full w-full bg-transparent overflow-hidden">
      <PanelHeader title="Aura" onClose={onClose} />

      {sessionId && turns.length > 0 ? (
        <>
          <StickToBottom className="flex-1 min-h-0 relative" resize="smooth" initial="instant" role="log">
            <StickToBottom.Content className="flex flex-col px-4 pt-3">
              {turns.map((turn, index) => {
                const isLast = index === turns.length - 1;
                return (
                  <AgentTurnMessage
                    key={turn.user?.id ?? turn.assistant?.id}
                    turn={turn}
                    runningNodes={isLast && isRunning ? chainNodes : undefined}
                    variant="overlay"
                    onRetry={isLast ? () => retryTask(sessionId) : undefined}
                  />
                );
              })}
            </StickToBottom.Content>
          </StickToBottom>

          <PendingApproval sessionId={sessionId} className="mx-3 mb-3" />

          <div className="shrink-0 flex items-center justify-between px-4 py-2 select-none border-t border-white/[0.06]">
            <span className="text-[10px] text-[rgba(232,234,240,0.25)]">
              {turns.length} turn{turns.length !== 1 ? "s" : ""}
            </span>
            <button
              onClick={() => clearTask(sessionId)}
              className="flex items-center gap-1.5 text-[10px] font-semibold px-2.5 py-1 rounded-[8px] transition-all cursor-pointer animate-fadeIn text-[rgba(232,234,240,0.4)] hover:text-[#E8EAF0] hover:bg-white/[0.06]"
            >
              <RotateCw size={10} />
              Clear session
            </button>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3">
          <EmptyChat />
        </div>
      )}
    </div>
  );
}
