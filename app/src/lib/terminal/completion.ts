import type { FileNode } from "../ipc";
import { joinPath } from "../paths";

/** The rest of the newest command that starts with `input`. `history` starts with the oldest. */
export function completeFromHistory(input: string, history: string[]): string {
  if (!input.trim()) return "";
  const start = input.toLowerCase();
  for (let index = history.length - 1; index >= 0; index--) {
    const command = history[index];
    if (command && command.length > input.length && command.toLowerCase().startsWith(start)) {
      return command.slice(input.length);
    }
  }
  return "";
}

interface PathToComplete {
  /** The folder as the user typed it, or empty for the current one. */
  directory: string;
  prefix: string;
}

/** What the last word of a command could be the beginning of, or null when it is no path. */
export function pathToComplete(input: string): PathToComplete | null {
  const word = /\S*$/.exec(input)?.[0] ?? "";
  const isCommandName = input.trimStart() === word;
  if (isCommandName && !/[\\/]/.test(word) && !word.startsWith(".")) return null;
  // The app does not know the home folder of the shell.
  if (word.startsWith("~")) return null;
  const nameStart = Math.max(word.lastIndexOf("/"), word.lastIndexOf("\\")) + 1;
  return { directory: word.slice(0, nameStart), prefix: word.slice(nameStart) };
}

export function resolveDirectory(cwd: string, directory: string): string {
  if (!directory) return cwd;
  return /^(?:[a-zA-Z]:)?[\\/]/.test(directory) ? directory : joinPath(cwd, directory);
}

/** The rest of the first name that starts with `prefix`. Folders come first. */
export function completeName(prefix: string, entries: FileNode[]): string {
  const start = prefix.toLowerCase();
  const [match] = entries
    .filter(({ name }) => name.toLowerCase().startsWith(start) && (prefix.startsWith(".") || !name.startsWith(".")))
    .sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
  return match ? match.name.slice(prefix.length) + (match.is_dir ? "/" : "") : "";
}
