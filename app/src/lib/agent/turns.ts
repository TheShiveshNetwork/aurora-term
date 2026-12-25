import type { ChatMessage } from "../../stores/useAgentStore";

export interface Turn {
  user: ChatMessage | null;
  assistant: ChatMessage | null;
}

/** Pairs each question with its answer. Either of them can be missing. */
export function groupTurns(messages: ChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    const last = turns.at(-1);
    if (message.role === "user") turns.push({ user: message, assistant: null });
    else if (last && !last.assistant) last.assistant = message;
    else turns.push({ user: null, assistant: message });
  }
  return turns;
}
