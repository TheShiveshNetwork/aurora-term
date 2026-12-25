import * as path from 'node:path';

// The app sets this when a project is opened. The working directory of this
// process is a different one: in development it is the folder of the package.
let workspaceRoot = process.cwd();

/** Returns false for a path that is not absolute. */
export function setWorkspaceRoot(root: string): boolean {
  if (!path.isAbsolute(root)) return false;
  workspaceRoot = path.normalize(root);
  return true;
}

export function getWorkspaceRoot(): string {
  return workspaceRoot;
}

/** Relative paths belong to the workspace. */
export function resolvePath(filePath: string): string {
  return path.resolve(workspaceRoot, filePath);
}
