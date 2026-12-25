import { useAgentStore } from "../../stores/useAgentStore";
import { system } from "../ipc";

const INTERVAL_MS = 300;

/** Reads once what the agent thinks. It also answers without this, so errors do not matter. */
export async function readThinking(sessionId: string, isWatching: () => boolean) {
  const thinking = await system.agentGetThinking(sessionId).catch(() => null);
  if (thinking?.status !== "ok" || !isWatching()) return;
  const { streamPlanning, streamConclusion } = useAgentStore.getState();
  if (thinking.planning) streamPlanning(sessionId, thinking.planning);
  if (thinking.conclusion) streamConclusion(sessionId, thinking.conclusion);
}

/** Shows what the agent thinks while it works, until the returned function is called. */
export function watchThinking(sessionId: string, isCurrent: () => boolean): () => void {
  let stopped = false;
  const isWatching = () => !stopped && isCurrent();
  void (async () => {
    while (isWatching()) {
      await readThinking(sessionId, isWatching);
      await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    }
  })();
  return () => {
    stopped = true;
  };
}
