import { useAppShellStore } from "../../stores/useAppShellStore";
import { system } from "../ipc";

/** Drive letter (`C:\`), UNC (`\\server\share`), or a POSIX root (`/home`). */
const ABSOLUTE = /^(?:[a-zA-Z]:[\\/]|[\\/])/;

/**
 * The absolute path of a file that the agent names. Relative ones belong to
 * `workspace`, the folder of the run, or else to the folder that is open.
 */
export function resolveAgentPath(path: string, workspace?: string): string {
  return agentPathCandidates(path, workspace)[0] ?? "";
}

/**
 * Path for display: relative to the open project when the file lives inside it,
 * so the UI shows `src/app/main.ts` rather than a machine-specific absolute path.
 * Files outside the project keep their absolute path, since a relative form
 * would be misleading. Separators are normalised to forward slashes.
 */
export function projectRelativePath(path: string, base?: string): string {
  const normalized = path.replace(/\\/g, "/");
  const activeProject = useAppShellStore.getState().projectDir;
  const activeCwd = useAppShellStore.getState().cwdAbsolute;
  const root = (base ?? activeProject ?? activeCwd ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

  if (!root) return normalized;
  const comparable = /^[a-zA-Z]:/.test(root) ? normalized.toLowerCase() : normalized;
  const comparableRoot = /^[a-zA-Z]:/.test(root) ? root.toLowerCase() : root;
  if (comparable === comparableRoot) return "";
  if (comparable.startsWith(`${comparableRoot}/`)) {
    return normalized.slice(root.length + 1);
  }
  return normalized;
}

function joinBase(base: string, relative: string): string {
  const separator = base.includes("\\") ? "\\" : "/";
  return `${base.replace(/[\\/]+$/, "")}${separator}${relative
    .replace(/^\.\//, "")
    .replace(/[\\/]+/g, separator)}`;
}

/** Every plausible location, the best one first. Old sessions have relative paths without their folder. */
function agentPathCandidates(path: string, workspace?: string): string[] {
  const trimmed = path.trim();
  if (!trimmed) return [];
  if (ABSOLUTE.test(trimmed)) return [trimmed];

  const { projectDir, cwdAbsolute } = useAppShellStore.getState();
  const bases = [workspace, projectDir, cwdAbsolute].filter((base): base is string => !!base);

  const seen = new Set<string>();
  const options: string[] = [];
  for (const base of bases) {
    const candidate = joinBase(base, trimmed);
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    options.push(candidate);
  }
  return options.length > 0 ? options : [trimmed];
}

/**
 * Resolves to the first candidate that actually exists, falling back to the
 * primary guess so callers still get a usable path when nothing matches.
 */
export async function resolveExistingAgentPath(
  path: string,
): Promise<{ path: string; exists: boolean }> {
  const options = agentPathCandidates(path);
  for (const option of options) {
    try {
      if (await system.pathExists(option)) return { path: option, exists: true };
    } catch {
      // keep trying the next candidate
    }
  }
  return { path: options[0] ?? path, exists: false };
}
