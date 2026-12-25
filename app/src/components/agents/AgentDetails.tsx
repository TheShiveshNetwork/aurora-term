import { useEffect, useState } from "react";
import { changeBadge } from "../../lib/agent/changeBadge";
import { projectRelativePath, resolveExistingAgentPath } from "../../lib/agent/paths";
import { system } from "../../lib/ipc";
import { parentDirectory } from "../../lib/paths";
import { openFile } from "../../lib/tabs";
import { type AgentFileChange, DEFAULT_SESSION_STATE, useAgentStore } from "../../stores/useAgentStore";
import { PanelHeader } from "./PanelHeader";

/** The files that the model names can belong to the project or to the folder of the agent. */
async function findFile(path: string) {
  const workspace = await system.agentGetWorkspace().catch(() => null);
  return resolveExistingAgentPath(path, workspace ? [workspace.processCwd] : []);
}

/**
 * Deleted means that the file is gone from a folder that still exists.
 * Otherwise the path was probably just resolved against another folder.
 */
async function isDeleted(path: string): Promise<boolean> {
  const file = await findFile(path);
  if (file.exists) return false;
  const parent = parentDirectory(file.path);
  return !parent || system.pathExists(parent);
}

function useDeletedFiles(files: AgentFileChange[]): Set<string> {
  const [deleted, setDeleted] = useState(new Set<string>());
  useEffect(() => {
    let cancelled = false;
    Promise.all(files.map(async ({ path }) => ((await isDeleted(path)) ? path : null)))
      .then((paths) => {
        if (!cancelled) setDeleted(new Set(paths.filter((path) => path !== null)));
      })
      .catch((error) => console.warn("Failed to check the files of the agent:", error));
    return () => {
      cancelled = true;
    };
  }, [files]);
  return deleted;
}

export function AgentDetails({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const session = useAgentStore((state) => (sessionId ? state.sessions[sessionId] : undefined)) ?? DEFAULT_SESSION_STATE;
  const { filesChanged } = session;
  const deleted = useDeletedFiles(filesChanged);

  const open = async (path: string) => {
    openFile((await findFile(path)).path);
  };

  return (
    <div className="flex flex-col h-full w-full bg-transparent overflow-hidden">
      <PanelHeader title="Agent Details" onClose={onClose} />

      <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-4 space-y-2 text-xs text-on-surface-variant/80 select-text">
        <div className="font-bold tracking-wider text-white/40 select-none">Files Modified ({filesChanged.length})</div>
        {filesChanged.length === 0 ? (
          <div className="text-white/30 italic">No files modified in this session yet.</div>
        ) : (
          <div className="rounded-sm border border-white/[0.06] overflow-hidden divide-y divide-white/[0.05]">
            {filesChanged.map((file) => {
              const badge = changeBadge(file, deleted.has(file.path));
              return (
                <button
                  key={file.path}
                  onClick={() => void open(file.path)}
                  title={`${badge.label} - ${file.path}`}
                  className="w-full flex items-center gap-2 px-3 py-2 hover:bg-white/[0.03] transition-colors cursor-pointer select-none"
                >
                  <span
                    aria-label={badge.label}
                    className={`grid place-items-center w-[15px] h-[15px] shrink-0 rounded-[3px] text-[9px] font-bold leading-none ${badge.tone}`}
                  >
                    {badge.letter}
                  </span>
                  <span className="font-mono font-medium text-on-surface truncate">
                    {projectRelativePath(file.path) || file.path}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
