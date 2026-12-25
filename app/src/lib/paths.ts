/** Paths come from the OS as they are, so both separators have to be handled. */

export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function parentDirectory(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (index < 0) return "";
  const parent = trimmed.slice(0, index);
  // The root of a drive or of the file system keeps its separator.
  return parent === "" || /^[a-zA-Z]:$/.test(parent) ? trimmed.slice(0, index + 1) : parent;
}

export function joinPath(directory: string, name: string): string {
  const separator = directory.includes("\\") ? "\\" : "/";
  // Git reports names with forward slashes on Windows too.
  const child = separator === "\\" ? name.replace(/\//g, separator) : name;
  return /[\\/]$/.test(directory) ? directory + child : directory + separator + child;
}

/**
 * A form for comparisons only: forward slashes and no `file://` scheme, and in
 * lowercase with a drive letter, because Windows ignores the case.
 */
export function normalizePath(path: string): string {
  let normalized = path.trim();
  if (normalized.startsWith("file://")) {
    normalized = normalized.slice("file://".length).replace(/^\/+(?=[a-zA-Z]:)/, "");
  }
  normalized = normalized.replace(/\\/g, "/");
  return /^[a-zA-Z]:/.test(normalized) ? normalized.toLowerCase() : normalized;
}

export function pathsEqual(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

/** Whether `path` is `directory` or something below it. */
export function isWithin(path: string, directory: string): boolean {
  const child = normalizePath(path);
  const parent = normalizePath(directory).replace(/\/+$/, "");
  return child === parent || child.startsWith(`${parent}/`);
}

/** `path` as seen from `base`, or unchanged when it is somewhere else. */
export function relativePath(path: string, base: string): string {
  if (!base || !isWithin(path, base)) return path;
  const length = base.replace(/[\\/]+$/, "").length;
  return path.slice(length).replace(/^[\\/]+/, "") || ".";
}
