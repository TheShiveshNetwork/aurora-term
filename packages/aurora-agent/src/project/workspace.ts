import { AsyncLocalStorage } from 'node:async_hooks';
import * as path from 'node:path';

/** Each window of the app has a project, so the folder belongs to the request and not to this process. */
const workspace = new AsyncLocalStorage<string>();

/** Does the work with relative paths that belong to `root`. */
export function inWorkspace<Result>(root: string | null | undefined, work: () => Result): Result {
  return root && path.isAbsolute(root) ? workspace.run(path.normalize(root), work) : work();
}

export function getWorkspaceRoot(): string {
  return workspace.getStore() ?? process.cwd();
}

export function resolvePath(filePath: string): string {
  return path.resolve(getWorkspaceRoot(), filePath);
}
