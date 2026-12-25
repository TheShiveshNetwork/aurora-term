import { create } from "zustand";
import type { AgentTitleSource } from "@aurora/types";
import type { AgentToolArgs } from "../lib/ipc";
import { generatePlaceholderTitle } from "../lib/agent/sessionTitle";

export type AgentType = "terminal" | "developer";

/**
 * A single file the agent wrote during one turn, captured with the content that
 * existed immediately before the write. This is the only reliable way to undo a
 * turn: the sidecar discards the previous bytes after writing, and the session's
 * cumulative `filesChanged` list dedupes by path so it cannot answer "what did
 * *this* message change".
 */
export interface TurnFileChange {
  path: string;
  /** null means the file did not exist and the write created it. */
  previousContent: string | null;
  /**
   * Content the agent's write actually produced, captured after the write. Undo
   * compares against this rather than against `previousContent`: for any real
   * write the two always differ, so comparing to it would refuse every revert.
   * `undefined` means the write predates this field and could not be verified.
   */
  writtenContent?: string | null;
  toolName: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  isError?: boolean;
  durationMs?: number;
  chainNodes?: ChainNode[];
  /** Only on assistant messages: the writes this turn performed. */
  fileChanges?: TurnFileChange[];
  agentType?: AgentType;
}

interface AgentCommand {
  command: string;
  explanation: string;
  status: "running" | "success" | "error" | "cancelled" | "requires_action";
  durationMs?: number;
}

export interface ChainNode {
  id: string;
  type: "planning" | "command" | "complete" | "error";
  label: string;
  subLabel?: string;
  status: "pending" | "active" | "done" | "failed";
  command?: string;
  durationMs?: number;
  content?: string;
}

/** A file that the agent wants to write or has written in this session. */
export interface AgentFileChange {
  path: string;
  type: "write" | "patch";
  status: "pending" | "approved" | "rejected";
}

/** A tool that waits for the user. */
export interface PendingToolCall {
  runId: string;
  toolCallId?: string | null;
  name: string;
  args: AgentToolArgs;
}

export interface SessionAgentState {
  /** The run that is in progress, or the last one. */
  taskId: string | null;
  originalGoal: string;
  /** The folder that was open when the run started. Its relative paths belong to it. */
  workspace: string;
  status: "idle" | "planning" | "executing" | "paused" | "completed" | "error";
  queue: AgentCommand[];
  stepCount: number;
  chainNodes: ChainNode[];
  conclusionThinking: string;
  chatHistory: ChatMessage[];
  agentType: AgentType;
  agentMode: "plan" | "build";
  filesChanged: AgentFileChange[];
  /** What the current run wrote; it moves into the message at the end of the run. */
  pendingFileChanges: TurnFileChange[];
  pendingToolCall: PendingToolCall | null;
  model?: string;
  isAgentViewSession?: boolean;
  title?: string;
  /** Who produced `title`. Precedence is manual > model > heuristic. */
  titleSource?: AgentTitleSource;
  /** True while the agent is trying to produce a better title. */
  titlePending?: boolean;
  startedAt?: number;
  /** Session creation time. Stable, and what the sidebar groups by. */
  createdAt?: number;
  /** Last meaningful change (title, goal, model, transcript). */
  updatedAt?: number;
  /** True once the agent has been asked to name this session. */
  titleAttempted?: boolean;
}

export const DEFAULT_SESSION_STATE: SessionAgentState = {
  taskId: null,
  originalGoal: "",
  workspace: "",
  status: "idle",
  queue: [],
  stepCount: 0,
  chainNodes: [],
  conclusionThinking: "",
  chatHistory: [],
  agentType: "terminal",
  agentMode: "build",
  filesChanged: [],
  pendingFileChanges: [],
  pendingToolCall: null,
};

/** The agent works on an answer, or waits for the user to approve a step. */
export function isRunActive(status: SessionAgentState["status"]): boolean {
  return status === "planning" || status === "executing" || status === "paused";
}

interface AgentStore {
  sessions: Record<string, SessionAgentState>;

  startTask: (sessionId: string, task: { id: string; goal: string; agentType: AgentType; model?: string; workspace: string }) => void;
  setStatus: (sessionId: string, status: SessionAgentState["status"]) => void;
  completeTask: (sessionId: string, message: string) => void;
  failTask: (sessionId: string, message: string) => void;
  clearTask: (sessionId: string) => void;
  incrementStep: (sessionId: string) => void;

  /** Returns the index of the command in the queue. */
  addCommand: (sessionId: string, command: AgentCommand) => number;
  updateCommand: (sessionId: string, index: number, updates: Partial<AgentCommand>) => void;

  streamPlanning: (sessionId: string, text: string) => void;
  streamConclusion: (sessionId: string, text: string) => void;

  addChainNode: (sessionId: string, node: Omit<ChainNode, "id">) => string;
  updateChainNode: (sessionId: string, id: string, updates: Partial<ChainNode>) => void;

  addChatMessage: (sessionId: string, message: Omit<ChatMessage, "id" | "timestamp">) => void;
  /** Remembers a write of the current run, so that it can be undone later. */
  recordTurnFileChange: (sessionId: string, change: TurnFileChange) => void;
  /**
   * Removes a user message and the assistant reply that followed it, restoring
   * the chain-of-thought view to the newest surviving turn.
   */
  removeTurn: (sessionId: string, userMessageId: string) => void;

  setFileChange: (sessionId: string, change: AgentFileChange) => void;
  setPendingToolCall: (sessionId: string, toolCall: PendingToolCall | null) => void;
  setAgentModel: (sessionId: string, model: string | undefined) => void;
  /** Ends everything that a stopped run still shows as in progress. */
  finalizeInterruptedRun: (sessionId: string) => void;

  activeAgentSessionId: string | null;
  setActiveAgentSessionId: (id: string | null) => void;
  createAgentSession: () => string;
  renameAgentSession: (sessionId: string, title: string) => void;
  /** Applies a model-written title unless the user already renamed the session. */
  applyGeneratedTitle: (sessionId: string, title: string) => void;
  setTitlePending: (sessionId: string, pending: boolean) => void;
  /** Records that a naming attempt was made so it is not retried on every launch. */
  markTitleAttempted: (sessionId: string) => void;
  deleteAgentSession: (sessionId: string) => void;
  /** Inserts sessions restored from disk without clobbering live ones. */
  hydrateSessions: (sessions: Record<string, SessionAgentState>) => void;
}

function genId() {
  return Math.random().toString(36).substring(2, 10);
}

/**
 * Changes to these count as activity in a session. The rest is the progress of a
 * run, which would move old sessions to the top of the list.
 */
const MEANINGFUL_KEYS = new Set([
  "title",
  "titleSource",
  "originalGoal",
  "model",
  "agentType",
  "agentMode",
  "chatHistory",
  "pendingFileChanges",
]);

type SetAgentStore = (update: (state: AgentStore) => Partial<AgentStore>) => void;

function updateSession(
  set: SetAgentStore,
  sessionId: string,
  updates: Partial<SessionAgentState> | ((previous: SessionAgentState) => Partial<SessionAgentState>),
) {
  set((state) => {
    const previous = state.sessions[sessionId] ?? DEFAULT_SESSION_STATE;
    const next = typeof updates === "function" ? updates(previous) : updates;
    const meaningful = Object.keys(next).some((key) => MEANINGFUL_KEYS.has(key));
    return {
      sessions: {
        ...state.sessions,
        [sessionId]: {
          ...previous,
          ...next,
          updatedAt: next.updatedAt ?? (meaningful ? Date.now() : previous.updatedAt),
        },
      },
    };
  });
}

function shorten(text: string): string {
  return text.length > 50 ? `${text.slice(0, 50)}\u2026` : text;
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  sessions: {},
  activeAgentSessionId: null,
  setActiveAgentSessionId: (id) => set({ activeAgentSessionId: id }),

  createAgentSession: () => {
    const id = "agent-session-" + genId();
    const now = Date.now();
    const newSession: SessionAgentState = {
      ...DEFAULT_SESSION_STATE,
      isAgentViewSession: true,
      // Placeholder until the agent names the session.
      title: generatePlaceholderTitle(),
      titleSource: "placeholder",
      // Stamped up front so a session that never receives a message still has a
      // time to sort and group by in the sidebar.
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: newSession,
      },
      activeAgentSessionId: id,
    }));
    return id;
  },

  renameAgentSession: (sessionId, title) => {
    updateSession(set, sessionId, { title, titleSource: "manual" });
  },

  applyGeneratedTitle: (sessionId, title) => {
    const current = get().sessions[sessionId];
    if (current?.titleSource !== "placeholder") return;
    updateSession(set, sessionId, { title, titleSource: "model", titlePending: false });
  },

  setTitlePending: (sessionId, pending) => {
    const current = get().sessions[sessionId];
    if (!current || current.titlePending === pending) return;
    updateSession(set, sessionId, { titlePending: pending });
  },

  markTitleAttempted: (sessionId) => {
    const current = get().sessions[sessionId];
    if (!current || current.titleAttempted) return;
    updateSession(set, sessionId, { titleAttempted: true });
  },

  hydrateSessions: (restored) =>
    set((state) => {
      // A live session can have progress that is not on disk yet.
      const next = { ...restored, ...state.sessions };
      const active =
        state.activeAgentSessionId ?? Object.keys(next).find((id) => next[id]?.isAgentViewSession) ?? null;
      return { sessions: next, activeAgentSessionId: active };
    }),

  deleteAgentSession: (sessionId) => {
    set((state) => {
      const sessions = { ...state.sessions };
      delete sessions[sessionId];
      let nextActiveId = state.activeAgentSessionId;
      if (state.activeAgentSessionId === sessionId) {
        const remaining = Object.keys(sessions).filter((id) => sessions[id]?.isAgentViewSession);
        nextActiveId = remaining.at(-1) ?? null;
      }
      return { sessions, activeAgentSessionId: nextActiveId };
    });
  },

  startTask: (sessionId, { id, goal, agentType, model, workspace }) =>
    updateSession(set, sessionId, (previous) => ({
      taskId: id,
      originalGoal: goal,
      workspace,
      agentType,
      model: model ?? previous.model,
      status: "executing",
      queue: [],
      stepCount: 0,
      conclusionThinking: "",
      startedAt: Date.now(),
      pendingFileChanges: [],
      pendingToolCall: null,
      chainNodes: [{ id: genId(), type: "planning", label: "Planning", status: "active" }],
      ...(previous.title ? {} : { title: generatePlaceholderTitle(), titleSource: "placeholder" }),
    })),

  setStatus: (sessionId, status) => updateSession(set, sessionId, { status }),

  completeTask: (sessionId, message) =>
    updateSession(set, sessionId, (previous) => {
      const conclusion: Omit<ChainNode, "id"> = {
        type: "complete",
        label: "Conclusion",
        subLabel: shorten(message),
        content: previous.conclusionThinking || message,
        status: "done",
      };
      const nodes = previous.chainNodes.map((node): ChainNode =>
        node.type === "complete"
          ? { ...node, ...conclusion }
          : node.status === "active"
            ? { ...node, status: "done" }
            : node,
      );
      return {
        status: "completed",
        chainNodes: nodes.some((node) => node.type === "complete") ? nodes : [...nodes, { ...conclusion, id: genId() }],
      };
    }),

  failTask: (sessionId, message) =>
    updateSession(set, sessionId, (previous) => ({
      status: "error",
      startedAt: undefined,
      chainNodes: [
        ...previous.chainNodes.map((node): ChainNode =>
          node.status === "active" ? { ...node, status: "failed" } : node,
        ),
        { id: genId(), type: "error", label: "Error", subLabel: shorten(message), status: "failed" },
      ],
    })),

  clearTask: (sessionId) => updateSession(set, sessionId, DEFAULT_SESSION_STATE),

  incrementStep: (sessionId) =>
    updateSession(set, sessionId, (previous) => ({ stepCount: previous.stepCount + 1 })),

  addCommand: (sessionId, command) => {
    updateSession(set, sessionId, (previous) => ({ queue: [...previous.queue, command] }));
    return (get().sessions[sessionId]?.queue.length ?? 1) - 1;
  },

  updateCommand: (sessionId, index, updates) =>
    updateSession(set, sessionId, (previous) => ({
      queue: previous.queue.map((command, i) => (i === index ? { ...command, ...updates } : command)),
    })),

  streamPlanning: (sessionId, text) =>
    updateSession(set, sessionId, (previous) => ({
      chainNodes: previous.chainNodes.map((node) => (node.type === "planning" ? { ...node, content: text } : node)),
    })),

  streamConclusion: (sessionId, text) =>
    updateSession(set, sessionId, (previous) => {
      const shown = previous.chainNodes.some((node) => node.type === "complete");
      return {
        conclusionThinking: text,
        chainNodes: shown
          ? previous.chainNodes.map((node) => (node.type === "complete" ? { ...node, content: text } : node))
          : [
              // Only one step at a time shows that it is in progress.
              ...previous.chainNodes.map((node): ChainNode =>
                node.type === "planning" && node.status === "active" ? { ...node, status: "done" } : node,
              ),
              { id: genId(), type: "complete", label: "Conclusion", status: "active", content: text },
            ],
      };
    }),

  addChainNode: (sessionId, node) => {
    const id = genId();
    updateSession(set, sessionId, (prev) => ({
      chainNodes: [...prev.chainNodes, { ...node, id }],
    }));
    return id;
  },

  updateChainNode: (sessionId, id, updates) =>
    updateSession(set, sessionId, (prev) => ({
      chainNodes: prev.chainNodes.map((n) =>
        n.id === id ? { ...n, ...updates } : n
      ),
    })),

  addChatMessage: (sessionId, msg) =>
    updateSession(set, sessionId, (prev) => ({
      chatHistory: [
        ...prev.chatHistory,
        { ...msg, id: genId(), timestamp: Date.now() },
      ],
    })),

  recordTurnFileChange: (sessionId, change) =>
    updateSession(set, sessionId, (previous) => {
      const earlier = previous.pendingFileChanges.find((other) => other.path === change.path);
      return {
        pendingFileChanges: [
          ...previous.pendingFileChanges.filter((other) => other !== earlier),
          // Undoing goes back to the content from before the run.
          earlier ? { ...change, previousContent: earlier.previousContent } : change,
        ],
      };
    }),

  removeTurn: (sessionId, userMessageId) => {
    const current = get().sessions[sessionId];
    if (!current) return;

    const index = current.chatHistory.findIndex((m) => m.id === userMessageId);
    if (index === -1) return;

    const reply = current.chatHistory[index + 1];
    const drop = new Set([userMessageId]);
    if (reply?.role === "assistant") drop.add(reply.id);

    const chatHistory = current.chatHistory.filter((m) => !drop.has(m.id));
    const lastAssistant = [...chatHistory].reverse().find((m) => m.role === "assistant");

    updateSession(set, sessionId, {
      chatHistory,
      chainNodes: lastAssistant?.chainNodes ?? [],
      status: "idle",
      conclusionThinking: "",
    });
  },

  setFileChange: (sessionId, change) =>
    updateSession(set, sessionId, (previous) => ({
      filesChanged: [...previous.filesChanged.filter((file) => file.path !== change.path), change],
    })),

  setPendingToolCall: (sessionId, pendingToolCall) => updateSession(set, sessionId, { pendingToolCall }),

  setAgentModel: (sessionId, model) =>
    updateSession(set, sessionId, { model }),

  finalizeInterruptedRun: (sessionId) =>
    updateSession(set, sessionId, (previous) => ({
      chainNodes: previous.chainNodes.map((node): ChainNode =>
        node.status === "active" || node.status === "pending" ? { ...node, status: "failed" } : node,
      ),
      queue: previous.queue.map((command): AgentCommand =>
        command.status === "running" || command.status === "requires_action"
          ? { ...command, status: "cancelled" }
          : command,
      ),
      filesChanged: previous.filesChanged.map((file): AgentFileChange =>
        file.status === "pending" ? { ...file, status: "rejected" } : file,
      ),
      pendingToolCall: null,
    })),
}));
