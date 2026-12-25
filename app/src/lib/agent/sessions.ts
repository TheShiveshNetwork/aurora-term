import type { AgentMessageRecord, AgentSessionPatch, AgentSessionRestored, AgentTitleSource } from "@aurora/types";
import {
  type ChatMessage,
  DEFAULT_SESSION_STATE,
  isRunActive,
  type SessionAgentState,
  useAgentStore,
} from "../../stores/useAgentStore";
import { agentSessions as ipc } from "../ipc";
import { deriveSessionPreview } from "./sessionTitle";

const META_DEBOUNCE_MS = 400;
const MESSAGE_DEBOUNCE_MS = 1200;

type Sessions = Record<string, SessionAgentState>;
type Slot = "meta" | "messages";

/** What gets stored in the row of a session. The transcript has its own table. */
function toPersistedState(state: SessionAgentState): string {
  const { chatHistory: _chatHistory, ...rest } = state;
  return JSON.stringify(rest);
}

function fromPersistedState(raw: string): SessionAgentState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const state: SessionAgentState = { ...DEFAULT_SESSION_STATE, ...parsed };
    // The run ended together with the app.
    return isRunActive(state.status)
      ? { ...state, status: "idle", queue: [], pendingToolCall: null, pendingFileChanges: [] }
      : state;
  } catch {
    return null;
  }
}

/**
 * A session earns a row once it has said something. An untouched draft chat is
 * not history, so it stays in memory only until the first message arrives.
 */
function isPersistableSession(state: SessionAgentState): boolean {
  if (!state.isAgentViewSession) return false;
  return state.chatHistory.length > 0 || !!state.title || !!state.originalGoal;
}

function toMessageRecords(sessionId: string, chatHistory: ChatMessage[]): AgentMessageRecord[] {
  return chatHistory.map((msg, seq) => ({
    id: msg.id,
    sessionId,
    seq,
    role: msg.role,
    content: JSON.stringify(msg),
    createdAt: msg.timestamp,
  }));
}

function fromMessageRecords(records: AgentMessageRecord[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const record of records) {
    try {
      messages.push(JSON.parse(record.content) as ChatMessage);
    } catch {
      // Retention may have replaced an old body with a stub; skip it rather than
      // render an empty turn.
    }
  }
  return messages;
}

function buildSessionPatch(
  projectId: string,
  id: string,
  state: SessionAgentState,
): AgentSessionPatch {
  const patch: AgentSessionPatch = {
    id,
    projectId,
    agentType: state.agentType,
    agentMode: state.agentMode,
    status: state.status,
    state: toPersistedState(state),
  };
  if (state.model) patch.model = state.model;
  if (state.title) {
    patch.title = state.title;
    patch.titleSource = (state.titleSource ?? "placeholder") as AgentTitleSource;
  }
  if (state.originalGoal) {
    patch.goal = state.originalGoal;
    const preview = deriveSessionPreview(state.originalGoal);
    if (preview) patch.firstPrompt = preview;
  }
  return patch;
}

function messageIds(state: SessionAgentState): string {
  return JSON.stringify(state.chatHistory.map((message) => message.id));
}

/**
 * Mirrors the sessions of the agent view into SQLite; the sessions of terminal
 * tabs end with the tab. The row of a session is written soon after a change.
 * Its transcript follows later, so that a streaming answer is not written for
 * each part.
 */
class AgentSessionRepository {
  private projectId: string | null = null;
  private openRequests = 0;
  private sessions: Sessions = {};
  /** The project of each session. A running one can outlive a change of project. */
  private readonly owners = new Map<string, string>();
  /** What SQLite holds, to skip writes that change nothing. */
  private readonly written: Record<Slot, Map<string, string>> = { meta: new Map(), messages: new Map() };
  private readonly timers: Record<Slot, Map<string, ReturnType<typeof setTimeout>>> = {
    meta: new Map(),
    messages: new Map(),
  };

  getProjectId(): string | null {
    return this.projectId;
  }

  belongsToOtherProject(id: string): boolean {
    const owner = this.owners.get(id);
    return owner !== undefined && owner !== this.projectId;
  }

  /** Changes the project that new sessions belong to, and reads its sessions. */
  async openProject(path: string, label?: string): Promise<AgentSessionRestored[]> {
    this.flush();
    const request = ++this.openRequests;
    if (!path) {
      this.projectId = null;
      return [];
    }
    const { project, sessions } = await ipc.hydrate(path, label);
    if (request !== this.openRequests) return [];
    this.projectId = project.id;
    this.sync(this.sessions, {});
    return sessions;
  }

  /** Follows the store until the returned function is called. */
  start(): () => void {
    this.sync(useAgentStore.getState().sessions, {});
    return useAgentStore.subscribe((state, previous) => this.sync(state.sessions, previous.sessions));
  }

  private sync(sessions: Sessions, previous: Sessions) {
    this.sessions = sessions;
    if (sessions === previous) return;
    for (const id of Object.keys(previous)) {
      if (!sessions[id]) this.forget(id);
    }
    for (const [id, state] of Object.entries(sessions)) {
      if (state === previous[id] || !this.shouldMirror(id, state)) continue;
      this.schedule("meta", id, META_DEBOUNCE_MS);
      if (state.chatHistory !== previous[id]?.chatHistory) this.schedule("messages", id, MESSAGE_DEBOUNCE_MS);
    }
  }

  /** Once a session has a row it is mirrored, also when its chat is cleared. */
  private shouldMirror(id: string, state: SessionAgentState): boolean {
    if (!state.isAgentViewSession) return false;
    return this.owners.has(id) || (this.projectId !== null && isPersistableSession(state));
  }

  private schedule(slot: Slot, id: string, delay: number) {
    clearTimeout(this.timers[slot].get(id));
    this.timers[slot].set(
      id,
      setTimeout(() => this.write(slot, id), delay),
    );
  }

  private write(slot: Slot, id: string) {
    clearTimeout(this.timers[slot].get(id));
    this.timers[slot].delete(id);
    const state = this.sessions[id];
    const projectId = this.owners.get(id) ?? this.projectId;
    if (!state || !projectId) return;

    const patch = buildSessionPatch(projectId, id, state);
    const content = slot === "meta" ? JSON.stringify(patch) : messageIds(state);
    const written = this.written[slot];
    if (written.get(id) === content) return;
    this.owners.set(id, projectId);
    written.set(id, content);

    // The messages refer to the row, so it has to be there first.
    ipc
      .upsert(patch)
      .then(() =>
        slot === "messages" ? ipc.replaceMessages(id, toMessageRecords(id, state.chatHistory)) : undefined,
      )
      .catch((error) => {
        console.warn("Failed to store an agent session:", error);
        written.delete(id);
      });
  }

  /** Writes what still waits, for example because the window closes. */
  flush() {
    for (const slot of ["meta", "messages"] as const) {
      for (const id of [...this.timers[slot].keys()]) this.write(slot, id);
    }
  }

  private forget(id: string) {
    for (const slot of ["meta", "messages"] as const) {
      clearTimeout(this.timers[slot].get(id));
      this.timers[slot].delete(id);
      this.written[slot].delete(id);
    }
    this.owners.delete(id);
  }

  async rename(id: string, title: string): Promise<void> {
    this.written.meta.delete(id);
    await ipc.rename(id, title);
  }

  async remove(id: string): Promise<void> {
    this.forget(id);
    await ipc.remove(id);
  }

  /** Drops old sessions to limit the size of the database, except for `activeId`. */
  async prune(activeId: string | null): Promise<void> {
    if (activeId) await ipc.prune({ protect: [activeId] });
  }

  /** Turns a stored session into the state for the store. It is not written back. */
  restore(item: AgentSessionRestored): SessionAgentState | null {
    const stored = fromPersistedState(item.state);
    if (!stored) return null;
    const state: SessionAgentState = {
      ...stored,
      title: item.title ?? stored.title,
      titleSource: item.titleSource,
      // Asking for a title again would cost a call to the model at each launch.
      titleAttempted: true,
      titlePending: false,
      isAgentViewSession: true,
      chatHistory: fromMessageRecords(item.messages),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
    this.owners.set(item.id, item.projectId);
    this.written.meta.set(item.id, JSON.stringify(buildSessionPatch(item.projectId, item.id, state)));
    this.written.messages.set(item.id, messageIds(state));
    return state;
  }
}

export const agentSessionRepository = new AgentSessionRepository();

/** Asks the model for a title. Without an answer the session keeps the title that it has. */
export async function requestModelTitle(
  goal: string,
  model?: string,
): Promise<string | null> {
  try {
    const { title } = await ipc.generateTitle(goal, model);
    return title?.trim().slice(0, 80) || null;
  } catch (error) {
    console.warn("Failed to get a title for the agent session:", error);
    return null;
  }
}
