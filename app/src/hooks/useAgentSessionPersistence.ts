import { useEffect } from "react";
import { forgetAgentSession } from "../lib/agent/run";
import { agentSessionRepository, requestModelTitle } from "../lib/agent/sessions";
import { system } from "../lib/ipc";
import { isRunActive, type SessionAgentState, useAgentStore } from "../stores/useAgentStore";
import { useAppShellStore } from "../stores/useAppShellStore";

/** Asks the model to name each session that still has a made-up title. */
function nameSessions(sessions: Record<string, SessionAgentState>) {
  const projectId = agentSessionRepository.getProjectId();
  if (!projectId) return;
  for (const [id, session] of Object.entries(sessions)) {
    if (
      !session.isAgentViewSession ||
      session.titleSource !== "placeholder" ||
      session.titleAttempted ||
      !session.originalGoal
    ) {
      continue;
    }
    const { applyGeneratedTitle, markTitleAttempted, setTitlePending } = useAgentStore.getState();
    markTitleAttempted(id);
    setTitlePending(id, true);
    void requestModelTitle(session.originalGoal, session.model).then((title) => {
      if (title) applyGeneratedTitle(id, title);
      setTitlePending(id, false);
    });
  }
}

/** Replaces the sessions of the last project by those of the project that is open now. */
async function showProjectSessions(path: string, label: string, isCurrent: () => boolean) {
  const stored = await agentSessionRepository.openProject(path, label);
  if (!isCurrent()) return;
  for (const [id, session] of Object.entries(useAgentStore.getState().sessions)) {
    if (agentSessionRepository.belongsToOtherProject(id) && !isRunActive(session.status)) forgetAgentSession(id);
  }

  const live = useAgentStore.getState().sessions;
  const restored: Record<string, SessionAgentState> = {};
  for (const item of stored) {
    const state = live[item.id] ? null : agentSessionRepository.restore(item);
    if (state) restored[item.id] = state;
  }
  useAgentStore.getState().hydrateSessions(restored);
  await agentSessionRepository.prune(useAgentStore.getState().activeAgentSessionId);
}

/** Keeps the sessions of the agent view in the database, for each project. */
export function useAgentSessionPersistence() {
  const projectDir = useAppShellStore((state) => state.projectDir);
  const projectDirLabel = useAppShellStore((state) => state.projectDirLabel);

  useEffect(() => agentSessionRepository.start(), []);
  useEffect(() => useAgentStore.subscribe((state) => nameSessions(state.sessions)), []);

  useEffect(() => {
    // The agent resolves relative paths against the open project.
    if (projectDir) {
      system
        .agentSetWorkspace(projectDir)
        .catch((error) => console.warn("Failed to set the workspace of the agent:", error));
    }

    let cancelled = false;
    showProjectSessions(projectDir, projectDirLabel, () => !cancelled).catch((error) =>
      console.warn("Failed to load the history of the agent:", error),
    );
    return () => {
      cancelled = true;
    };
  }, [projectDir, projectDirLabel]);

  useEffect(() => {
    const flush = () => agentSessionRepository.flush();
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, []);
}
