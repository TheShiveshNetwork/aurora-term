import { approvePending, declinePending, submitAnswer } from "../../lib/agent/run";
import { useAgentStore } from "../../stores/useAgentStore";
import { ToolApprovalCard } from "./ToolApprovalCard";

/** Shows what the agent asks the user for, while it waits for an answer. */
export function PendingApproval({ sessionId, className }: { sessionId: string; className?: string }) {
  const session = useAgentStore((state) => state.sessions[sessionId]);
  if (session?.status !== "paused") return null;

  const { pendingToolCall, queue, workspace } = session;
  const command = queue.find((candidate) => candidate.status === "requires_action");
  const actions = {
    className,
    onApprove: () => void approvePending(sessionId),
    onSkip: () => void declinePending(sessionId),
  };

  if (pendingToolCall?.name === "ask_user") {
    return (
      <ToolApprovalCard
        {...actions}
        kind="question"
        question={pendingToolCall.args.question || "The agent has a clarifying question."}
        onAnswer={(answer) => void submitAnswer(sessionId, answer)}
      />
    );
  }
  if (command) {
    return (
      <ToolApprovalCard {...actions} kind="command" command={command.command} explanation={command.explanation} />
    );
  }
  if (!pendingToolCall) return null;
  return (
    <ToolApprovalCard
      {...actions}
      kind="file"
      toolName={pendingToolCall.name}
      args={pendingToolCall.args}
      workspace={workspace}
    />
  );
}
