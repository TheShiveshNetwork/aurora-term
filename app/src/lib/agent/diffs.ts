import { useAppShellStore } from "../../stores/useAppShellStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { system, type AgentToolArgs } from "../ipc";
import { baseName, pathsEqual } from "../paths";

export async function readIfPresent(path: string): Promise<string | null> {
  return (await system.pathExists(path)) ? system.readFileContent(path) : null;
}

/** Shows what the agent wants to do to a file, before the user decides on it. */
export async function openAgentDiff(sessionId: string, path: string, args: AgentToolArgs) {
  const current = (await readIfPresent(path)) ?? "";
  const { search, replace = "", content = "" } = args;
  closeAgentDiffs(sessionId, path);

  const { addTab, setActiveTabId } = useSessionStore.getState();
  const id = `diff-agent-${crypto.randomUUID()}`;
  addTab({
    id,
    name: `⚙ Draft: ${baseName(path)}`,
    type: "diff",
    filePath: path,
    diffOldContent: current,
    // With a function, because `$&` in a string has a meaning.
    diffNewContent: search ? current.replace(search, () => replace) : content,
    agentSessionId: sessionId,
    created_at: Date.now(),
  });
  // The chat of the agent view shows the change too.
  if (useAppShellStore.getState().viewMode !== "agent") setActiveTabId(id);
}

/** Closes the drafts of a session, or only the one for `path`. */
export function closeAgentDiffs(sessionId: string, path?: string) {
  const { tabs, removeTab } = useSessionStore.getState();
  for (const tab of tabs) {
    if (tab.agentSessionId === sessionId && (!path || (tab.filePath && pathsEqual(tab.filePath, path)))) {
      removeTab(tab.id);
    }
  }
}
