import { useAppShellStore } from "../stores/useAppShellStore";

/** The open folder, which new terminals start in. Empty when none is open. */
export function workspaceDirectory(): string {
  const { projectDir, cwdAbsolute } = useAppShellStore.getState();
  return projectDir || cwdAbsolute;
}

/** The same as `workspaceDirectory`, for components that have to follow it. */
export function useWorkspaceDirectory(): string {
  return useAppShellStore((state) => state.projectDir || state.cwdAbsolute);
}
