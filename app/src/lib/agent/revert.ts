import { type TurnFileChange, useAgentStore } from "../../stores/useAgentStore";
import { system } from "../ipc";
import { notifyError, notifyInfo } from "../notify";
import { readIfPresent } from "./diffs";
import { resolveAgentPath } from "./paths";
import { refreshOpenFile } from "./run";

type RestoreAction =
  /** Put the previous content back. */
  | "restore"
  /** The agent created the file, so undo removes it. */
  | "delete"
  /** Changed after the agent wrote it, so it stays. */
  | "conflict"
  /** Written before the app kept what the agent wrote, so it cannot be compared. */
  | "unverified";

/**
 * Decides what to do with one file when a turn is undone. The file is compared
 * to what the agent wrote, because only a later edit makes undo unsafe.
 */
export function decideRestore(current: string | null, change: TurnFileChange): RestoreAction {
  if (change.writtenContent === undefined) {
    return change.previousContent === null && current === null ? "restore" : "unverified";
  }
  if (current !== change.writtenContent) return "conflict";
  return change.previousContent === null ? "delete" : "restore";
}

/** Undoes one turn of the chat: its writes, the message of the user and the answer. */
export async function revertTurn(sessionId: string, userMessageId: string) {
  const { sessions, removeTurn } = useAgentStore.getState();
  const messages = sessions[sessionId]?.chatHistory ?? [];
  const index = messages.findIndex((message) => message.id === userMessageId);
  if (index === -1) return;

  const answer = messages[index + 1];
  const changes = (answer?.role === "assistant" && answer.fileChanges) || [];
  const conflicts: string[] = [];
  const unverified: string[] = [];

  for (const change of [...changes].reverse()) {
    const path = resolveAgentPath(change.path);
    try {
      const current = await readIfPresent(path);
      const action = decideRestore(current, change);
      if (action === "conflict") {
        conflicts.push(path);
        continue;
      }
      if (action === "unverified") unverified.push(path);
      if (change.previousContent !== null) await system.writeFileContent(path, change.previousContent);
      else if (action === "delete") await system.deletePath(path);
      refreshOpenFile(path);
    } catch (error) {
      console.warn(`Failed to undo the change to ${path}:`, error);
      conflicts.push(path);
    }
  }
  removeTurn(sessionId, userMessageId);

  if (conflicts.length > 0) {
    notifyError(
      `Reverted the message, but these files were left untouched, because they were edited after the agent wrote them or could not be written: ${conflicts.join(", ")}`,
    );
  } else if (unverified.length > 0) {
    notifyInfo(
      `Reverted the message. These files could not be compared to what the agent wrote: ${unverified.join(", ")}`,
    );
  }
}
