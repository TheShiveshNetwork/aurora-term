import { type AgentType, isRunActive, useAgentStore } from "../../stores/useAgentStore";
import { system } from "../ipc";
import { baseName } from "../paths";
import { workspaceDirectory } from "../workspace";
import { startTask } from "./run";
import { resolveSlashCommand } from "./slash";

export interface AttachedFile {
  name: string;
  path: string;
  content: string;
}

export async function readAttachment(path: string): Promise<AttachedFile> {
  return { path, name: baseName(path), content: await system.readFileContent(path) };
}

function withFiles(text: string, files: AttachedFile[]): string {
  if (files.length === 0) return text;
  const contents = files.map((file) => `### File: ${file.name} (${file.path})\n\`\`\`\n${file.content}\n\`\`\``);
  return `${text || "Review the attached files."}\n\nHere are some relevant files to reference:\n\n${contents.join("\n\n")}`;
}

interface PromptTarget {
  sessionId: string | null;
  /** Creates the session when the chat has none yet. */
  createSession: () => string;
  agentType: AgentType;
  model?: string;
  /** Where slash commands look for files. */
  cwd?: string;
}

/**
 * Answers a slash command. Returns what the agent should do for commands that
 * start a task, and false for text that is no command.
 */
async function answerSlashCommand(text: string, target: PromptTarget): Promise<string | boolean> {
  const { sessionId, agentType, model } = target;
  const status = sessionId ? useAgentStore.getState().sessions[sessionId]?.status : undefined;
  const command = await resolveSlashCommand(text, {
    cwd: target.cwd ?? workspaceDirectory(),
    model,
    isTaskRunning: status !== undefined && isRunActive(status),
  });
  if (command.goal) return command.goal;
  if (command.assistantMessage) {
    const id = sessionId ?? target.createSession();
    const { addChatMessage } = useAgentStore.getState();
    addChatMessage(id, { role: "user", content: text, agentType });
    addChatMessage(id, { role: "assistant", content: command.assistantMessage, agentType });
  }
  return command.handled;
}

/** Handles what the user typed for the agent: a slash command or a new task. */
export async function sendPrompt(text: string, files: AttachedFile[], target: PromptTarget) {
  const command = await answerSlashCommand(text, target);
  if (command === true) return;
  const goal = command || withFiles(text, files);
  startTask(target.sessionId ?? target.createSession(), goal, target.agentType, target.model);
}
