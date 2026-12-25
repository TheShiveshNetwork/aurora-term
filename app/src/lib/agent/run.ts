import { useAgentStore, isRunActive, type AgentType, type PendingToolCall } from "../../stores/useAgentStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { errorMessage } from "../errors";
import { config, system, type AgentStepResult, type AgentToolResult } from "../ipc";
import { notifyError, notifyInfo } from "../notify";
import { baseName } from "../paths";
import { workspaceDirectory } from "../workspace";
import { closeAgentDiffs, openAgentDiff, readIfPresent } from "./diffs";
import { sanitizeMessage } from "./envelope";
import { resolveAgentPath } from "./paths";
import { readThinking, watchThinking } from "./thinking";
import {
  endHiddenShell,
  interruptAgentCommand,
  isTerminalOccupied,
  releaseAgentCommand,
  runAgentCommand,
} from "./shell";

const MAX_STEPS = 15;

const TERMINAL_OCCUPIED =
  "The terminal is currently in an alternate screen buffer, so shell commands cannot be executed there. " +
  "Do NOT attempt to run terminal commands. Respond in natural language, or use your available tool calls " +
  "(read_file, list_directory, grep_search, glob, web_fetch, history_search) to gather information.";

const REPEATED_CALL =
  "You have just made exactly this call. Do not repeat it: use the result that you already have, or answer.";

/** Asks the agent for its next step. Resolves to null when the run was stopped before it could ask. */
type NextRequest = () => Promise<AgentStepResult | null>;

/** The last tool call of each session, to stop a model that repeats itself. */
const lastToolCalls = new Map<string, string>();

function getSession(sessionId: string) {
  return useAgentStore.getState().sessions[sessionId];
}

/** False once the user has stopped the run or has started another one. */
function isCurrent(sessionId: string, taskId: string): boolean {
  const session = getSession(sessionId);
  return session?.taskId === taskId && isRunActive(session.status);
}

/** Does one step after the other, until the run is over or has to wait for the user. */
async function advance(sessionId: string, taskId: string, first: NextRequest) {
  const stopWatching = watchThinking(sessionId, () => isCurrent(sessionId, taskId));
  try {
    let next: NextRequest | null = first;
    while (next && isCurrent(sessionId, taskId)) {
      const step = await next();
      if (!step || !isCurrent(sessionId, taskId)) return;
      next = await handleStep(sessionId, taskId, step);
    }
  } catch (error) {
    if (!isCurrent(sessionId, taskId)) return;
    console.error("The agent run failed:", error);
    finishRun(sessionId, "error", describeFailure(errorMessage(error)));
  } finally {
    stopWatching();
  }
}

function describeFailure(message: string): string {
  if (message.includes("API key") || message.includes("provider")) {
    return "No AI provider configured. Please go to Settings → AI and add an API key.";
  }
  if (message.includes("timeout") || message.includes("network")) {
    return "Network error contacting AI provider. Check your connection.";
  }
  return message;
}

/** Returns what to ask next, or nothing when the run is over or waits for the user. */
async function handleStep(sessionId: string, taskId: string, step: AgentStepResult): Promise<NextRequest | null> {
  switch (step.status) {
    case "error":
      finishRun(sessionId, "error", step.message || "An error occurred during agent planning");
      return null;
    case "executing":
      if (step.command) return handleCommand(sessionId, taskId, step.command, step.explanation, null);
      break;
    case "requires_approval":
      return handleToolCall(sessionId, taskId, {
        runId: step.run_id,
        toolCallId: step.tool_call_id,
        name: step.tool_name,
        args: step.args ?? {},
      });
  }
  await readThinking(sessionId, () => isCurrent(sessionId, taskId));
  if (isCurrent(sessionId, taskId)) finishRun(sessionId, "completed", step.message || "Task completed successfully");
  return null;
}

async function handleToolCall(
  sessionId: string,
  taskId: string,
  call: PendingToolCall,
): Promise<NextRequest | null> {
  const store = useAgentStore.getState();
  const { command, explanation, question } = call.args;

  // The explanation can differ for the same command.
  const key = `${call.name}:${command ?? JSON.stringify(call.args)}`;
  if (lastToolCalls.get(sessionId) === key) {
    return () => declineTool(sessionId, call, REPEATED_CALL);
  }
  lastToolCalls.set(sessionId, key);

  switch (call.name) {
    case "shell_terminal":
    case "shell_developer":
      return handleCommand(sessionId, taskId, command ?? "", explanation, call);

    case "write_file":
    case "patch_file":
      return handleWrite(sessionId, taskId, call);

    case "ask_user":
      store.addChainNode(sessionId, {
        type: "planning",
        label: "Asking a clarifying question…",
        subLabel: question,
        status: "active",
      });
      store.setPendingToolCall(sessionId, call);
      store.setStatus(sessionId, "paused");
      store.addChatMessage(sessionId, {
        role: "assistant",
        content: question || "A clarifying question has been asked",
      });
      return null;

    default:
      // The remaining tools only read.
      return () => approveTool(sessionId, call);
  }
}

async function handleCommand(
  sessionId: string,
  taskId: string,
  command: string,
  explanation: string | null | undefined,
  call: PendingToolCall | null,
): Promise<NextRequest | null> {
  const store = useAgentStore.getState();
  if (isTerminalOccupied(sessionId)) {
    return () =>
      call ? declineTool(sessionId, call, TERMINAL_OCCUPIED) : planStep(sessionId, taskId, { output: TERMINAL_OCCUPIED, exitCode: -1 });
  }

  const label = command.length > 35 ? `${command.slice(0, 35)}…` : command;
  const description = explanation || `Executing: ${command}`;
  // Only the tools let the user turn the review off; a command from a plain
  // answer has to look harmless as well.
  const needsReview = (await isReviewEnabled(sessionId)) || (!call && isSensitiveCommand(command));
  if (!isCurrent(sessionId, taskId)) return null;

  store.addChainNode(sessionId, { type: "command", label, subLabel: description, status: "pending", command });
  store.addCommand(sessionId, { command, explanation: description, status: "requires_action" });
  store.setPendingToolCall(sessionId, call);
  if (needsReview) {
    store.setStatus(sessionId, "paused");
    return null;
  }
  return () => runPendingCommand(sessionId, taskId);
}

/** Runs the command that was waiting, and gives its result to the agent. */
async function runPendingCommand(sessionId: string, taskId: string): Promise<AgentStepResult | null> {
  const store = useAgentStore.getState();
  const session = getSession(sessionId);
  const index = session?.queue.findIndex((command) => command.status === "requires_action") ?? -1;
  const pending = session?.queue[index];
  if (!session || !pending) throw new Error("There is no command to run.");
  const call = session.pendingToolCall;
  const node = session.chainNodes.find(
    (candidate) => candidate.status === "pending" && candidate.command === pending.command,
  );

  store.setPendingToolCall(sessionId, null);
  if (isTerminalOccupied(sessionId)) {
    store.updateCommand(sessionId, index, { status: "cancelled" });
    if (node) store.updateChainNode(sessionId, node.id, { status: "failed" });
    return call
      ? declineTool(sessionId, call, TERMINAL_OCCUPIED)
      : planStep(sessionId, taskId, { output: TERMINAL_OCCUPIED, exitCode: -1 });
  }

  store.updateCommand(sessionId, index, { status: "running" });
  if (node) store.updateChainNode(sessionId, node.id, { status: "active" });

  const startedAt = Date.now();
  const result = await runAgentCommand(sessionId, pending.command, session.workspace, () =>
    isCurrent(sessionId, taskId),
  );
  // The next task may have begun, and must not get this result.
  if (!result || !isCurrent(sessionId, taskId)) return null;
  // It makes sense to ask again for the result of a command that still runs.
  if (result.unfinished) lastToolCalls.delete(sessionId);

  const durationMs = Date.now() - startedAt;
  const succeeded = result.exitCode === 0;
  store.updateCommand(sessionId, index, { status: succeeded ? "success" : "error", durationMs });
  if (node) store.updateChainNode(sessionId, node.id, { status: succeeded ? "done" : "failed", durationMs });
  return call
    ? approveTool(sessionId, call, { stdout: result.output, stderr: "", exitCode: result.exitCode })
    : planStep(sessionId, taskId, result);
}

async function handleWrite(
  sessionId: string,
  taskId: string,
  call: PendingToolCall,
): Promise<NextRequest | null> {
  const path = resolveAgentPath(call.args.path ?? "", getSession(sessionId)?.workspace);
  const needsReview = await isReviewEnabled(sessionId);
  if (!isCurrent(sessionId, taskId)) return null;

  const store = useAgentStore.getState();
  store.addChainNode(sessionId, {
    type: "command",
    label: `${call.name === "write_file" ? "Write" : "Patch"} ${baseName(path)}`,
    subLabel: path,
    status: "active",
  });
  store.setPendingToolCall(sessionId, call);
  store.setFileChange(sessionId, { path, type: call.name === "write_file" ? "write" : "patch", status: "pending" });
  if (!needsReview) return () => writePendingFile(sessionId, taskId);

  store.setStatus(sessionId, "paused");
  await openAgentDiff(sessionId, path, call.args).catch((error) =>
    console.warn(`Failed to show the change to ${path}:`, error),
  );
  // The user can have answered while the file was read.
  if (getSession(sessionId)?.pendingToolCall !== call) closeAgentDiffs(sessionId, path);
  return null;
}

/** Lets the agent do the write that was waiting, and remembers how to undo it. */
async function writePendingFile(sessionId: string, taskId: string): Promise<AgentStepResult | null> {
  const store = useAgentStore.getState();
  const call = getSession(sessionId)?.pendingToolCall;
  if (!call) throw new Error("There is no file to write.");

  const path = settleFileChange(sessionId, call, "approved");
  const previousContent = await readIfPresent(path).catch((error) => {
    console.warn(`The change to ${path} cannot be undone, because it could not be read before:`, error);
    return undefined;
  });
  if (!isCurrent(sessionId, taskId)) return null;
  try {
    return await approveTool(sessionId, call);
  } finally {
    const writtenContent = await readIfPresent(path).catch(() => undefined);
    // A refresh drops unsaved edits, so not when the write has failed.
    if (writtenContent !== undefined && writtenContent !== previousContent) {
      if (previousContent !== undefined) {
        store.recordTurnFileChange(sessionId, { path, previousContent, writtenContent, toolName: call.name });
      }
      refreshOpenFile(path);
    }
  }
}

function settleFileChange(sessionId: string, call: PendingToolCall, status: "approved" | "rejected"): string {
  const store = useAgentStore.getState();
  const path = resolveAgentPath(call.args.path ?? "", getSession(sessionId)?.workspace);
  const node = getSession(sessionId)?.chainNodes.find(
    (candidate) => candidate.status === "active" && candidate.subLabel === path,
  );
  store.setPendingToolCall(sessionId, null);
  store.setFileChange(sessionId, { path, type: call.name === "write_file" ? "write" : "patch", status });
  if (node) store.updateChainNode(sessionId, node.id, { status: status === "approved" ? "done" : "failed" });
  closeAgentDiffs(sessionId, path);
  return path;
}

/** Faster than the file watcher, which waits a moment. */
export function refreshOpenFile(path: string) {
  window.dispatchEvent(new CustomEvent("aurora-refresh-file", { detail: { path } }));
}

async function planStep(
  sessionId: string,
  taskId: string,
  previous: { output: string; exitCode: number } | null,
): Promise<AgentStepResult | null> {
  const session = getSession(sessionId);
  if (!session) return null;
  if (session.stepCount >= MAX_STEPS) {
    return {
      status: "completed",
      message: `Reached maximum steps (${MAX_STEPS}). Task may require manual completion.`,
    };
  }
  useAgentStore.getState().incrementStep(sessionId);

  const fileContext = await readFileContext(sessionId, session.workspace);
  if (!isCurrent(sessionId, taskId)) return null;
  let goal = previous ? null : session.originalGoal;
  if (goal && isTerminalOccupied(sessionId)) {
    goal += `\n\n[TERMINAL STATE] ${TERMINAL_OCCUPIED} Explain this in the \`message\` field of your normal JSON answer.`;
  }
  return system.agentPlanStep({
    session_id: sessionId,
    goal,
    last_output: previous?.output || null,
    exit_code: previous?.exitCode ?? null,
    agent_type: session.agentType,
    mode: session.agentMode,
    model: session.model,
    workspace: session.workspace,
    file_context: fileContext,
  });
}

function toolRequest(sessionId: string, { runId, toolCallId }: PendingToolCall) {
  const session = getSession(sessionId);
  return {
    agent_type: session?.agentType ?? "terminal",
    mode: session?.agentMode ?? "build",
    session_id: sessionId,
    model: session?.model,
    workspace: session?.workspace,
    runId,
    toolCallId,
  };
}

function approveTool(sessionId: string, call: PendingToolCall, result: AgentToolResult = {}) {
  return system.agentApproveTool({
    ...toolRequest(sessionId, call),
    resumeData: result,
  });
}

function declineTool(sessionId: string, call: PendingToolCall, feedback?: string) {
  return system.agentDeclineTool({ ...toolRequest(sessionId, call), feedback });
}

/** Terminals follow the setting for commands, everything else the one for writes. */
async function isReviewEnabled(sessionId: string): Promise<boolean> {
  const { ai } = await config.get();
  const isTerminal = useSessionStore.getState().tabs.some((tab) => tab.id === sessionId && tab.type === "terminal");
  return isTerminal ? ai.require_review_for_commands : ai.require_review_for_writes;
}

const SENSITIVE_COMMANDS =
  /[>]|\b(?:rm|mv|cp|del|erase|write-content|out-file|set-item|remove-item|copy-item|move-item|git\s+(?:push|commit)|pnpm|npm|yarn|bun|ssh|rsync|curl|wget|ftp|format|rd|rmdir)\b/i;

function isSensitiveCommand(command: string): boolean {
  return SENSITIVE_COMMANDS.test(command);
}

/** Describes the file that the session belongs to, with the selected lines. */
async function readFileContext(sessionId: string, workspace: string): Promise<string | undefined> {
  const tab = useSessionStore.getState().tabs.find((candidate) => candidate.id === sessionId);
  if (!tab?.filePath) return undefined;
  const selection = tab.selection?.text.trim() ? { path: tab.filePath, ...tab.selection } : null;
  try {
    const { context } = await system.agentFileContext(
      [tab.filePath],
      workspace || undefined,
      undefined,
      selection,
    );
    return context || undefined;
  } catch (error) {
    console.warn("Failed to describe the open file to the agent:", error);
    return undefined;
  }
}

function finishRun(sessionId: string, status: "completed" | "error", rawMessage: string) {
  const store = useAgentStore.getState();
  const message = sanitizeMessage(rawMessage);
  const startedAt = getSession(sessionId)?.startedAt;
  if (status === "completed") store.completeTask(sessionId, message);
  else {
    store.failTask(sessionId, message);
    notifyError(message);
  }
  store.finalizeInterruptedRun(sessionId);
  closeAgentDiffs(sessionId);
  addAnswer(sessionId, message, { isError: status === "error", startedAt });
}

function addAnswer(sessionId: string, content: string, run: { isError?: boolean; startedAt?: number }) {
  const session = getSession(sessionId);
  if (!session) return;
  const { chainNodes, agentType, pendingFileChanges } = session;
  useAgentStore.getState().addChatMessage(sessionId, {
    role: "assistant",
    content,
    isError: run.isError,
    durationMs: run.startedAt ? Date.now() - run.startedAt : 0,
    chainNodes,
    agentType,
    ...(pendingFileChanges.length > 0 && { fileChanges: pendingFileChanges }),
  });
}

/** Starts to work on a goal, in the session of a tab or of the agent view. */
export function startTask(sessionId: string, goal: string, agentType: AgentType, model?: string) {
  const store = useAgentStore.getState();
  const taskId = crypto.randomUUID();
  lastToolCalls.delete(sessionId);
  releaseAgentCommand(sessionId);
  closeAgentDiffs(sessionId);
  store.addChatMessage(sessionId, { role: "user", content: goal, agentType });
  store.startTask(sessionId, { id: taskId, goal, agentType, model, workspace: workspaceDirectory() });
  void advance(sessionId, taskId, () => planStep(sessionId, taskId, null));
}

export function retryTask(sessionId: string) {
  const session = getSession(sessionId);
  if (session?.originalGoal) startTask(sessionId, session.originalGoal, session.agentType, session.model);
}

/** Lets the agent do the step that waits for the user. */
export async function approvePending(sessionId: string) {
  const session = getSession(sessionId);
  if (session?.status !== "paused" || !session.taskId) return;
  const { taskId } = session;
  const name = session.pendingToolCall?.name;
  const isWrite = name === "write_file" || name === "patch_file";
  useAgentStore.getState().setStatus(sessionId, "executing");
  await advance(sessionId, taskId, () =>
    isWrite ? writePendingFile(sessionId, taskId) : runPendingCommand(sessionId, taskId),
  );
}

/** Tells the agent to go on without the step that waits for the user. */
export async function declinePending(sessionId: string) {
  const session = getSession(sessionId);
  if (session?.status !== "paused" || !session.taskId) return;
  const store = useAgentStore.getState();
  const call = session.pendingToolCall;
  if (!call) {
    finishRun(sessionId, "completed", "Task cancelled by user.");
    return;
  }

  store.setStatus(sessionId, "executing");
  store.setPendingToolCall(sessionId, null);
  if (call.name === "write_file" || call.name === "patch_file") settleFileChange(sessionId, call, "rejected");
  session.queue.forEach((command, index) => {
    if (command.status !== "requires_action") return;
    store.updateCommand(sessionId, index, { status: "cancelled" });
    const node = session.chainNodes.find(
      (candidate) => candidate.status === "pending" && candidate.command === command.command,
    );
    if (node) store.updateChainNode(sessionId, node.id, { status: "failed" });
  });
  await advance(sessionId, session.taskId, () => declineTool(sessionId, call));
}

export async function submitAnswer(sessionId: string, answer: string) {
  const session = getSession(sessionId);
  const call = session?.pendingToolCall;
  if (session?.status !== "paused" || !session.taskId || !call) return;
  const store = useAgentStore.getState();
  store.setStatus(sessionId, "executing");
  store.setPendingToolCall(sessionId, null);
  store.addChatMessage(sessionId, { role: "user", content: answer });
  await advance(sessionId, session.taskId, () => approveTool(sessionId, call, { answer }));
}

/** Stops the whole run. A terminal only gets a Ctrl+C and stays open. */
export function stopRun(sessionId: string) {
  const session = getSession(sessionId);
  if (!session || !isRunActive(session.status)) return;

  interruptAgentCommand(sessionId);
  const warn = (error: unknown) => console.warn("Failed to stop the agent:", error);
  // The next task starts without what this one has left behind.
  system.agentStopRun(sessionId).then(() => system.agentClearThread(sessionId)).catch(warn);

  const store = useAgentStore.getState();
  store.failTask(sessionId, "Cancelled by user");
  store.finalizeInterruptedRun(sessionId);
  closeAgentDiffs(sessionId);
  notifyInfo("Cancelled by user");
  addAnswer(sessionId, "Task cancelled by user.", { startedAt: session.startedAt });
}

export function clearTask(sessionId: string) {
  stopRun(sessionId);
  useAgentStore.getState().clearTask(sessionId);
  endHiddenShell(sessionId);
}

/** Drops what belongs to the session of a tab that is closed, or that was deleted. */
export function forgetAgentSession(sessionId: string) {
  if (!getSession(sessionId)) return;
  stopRun(sessionId);
  endHiddenShell(sessionId);
  closeAgentDiffs(sessionId);
  lastToolCalls.delete(sessionId);
  useAgentStore.getState().deleteAgentSession(sessionId);
}
