import { system } from "./ipc";
import { normalizePath } from "./paths";

export type LineEnding = "\n" | "\r\n";

export interface TextFile {
  /** Always with `\n` line endings, like the editor has them. */
  content: string;
  /** What the file uses for most of its lines. */
  lineEnding: LineEnding;
}

export async function readTextFile(path: string): Promise<TextFile> {
  const raw = await system.readFileContent(path);
  const windowsLines = raw.split("\r\n").length - 1;
  const lines = raw.split("\n").length - 1;
  return {
    content: raw.replace(/\r\n/g, "\n"),
    lineEnding: windowsLines > lines / 2 ? "\r\n" : "\n",
  };
}

/** The last write of each file that is not done yet. */
const writing = new Map<string, Promise<void>>();

/** Writes to one file one after the other, so that the newest content stays. */
export function writeTextFile(path: string, { content, lineEnding }: TextFile): Promise<void> {
  const key = normalizePath(path);
  const write = () => system.writeFileContent(path, content.replace(/\n/g, lineEnding));
  const current = (writing.get(key) ?? Promise.resolve()).then(write, write);
  writing.set(key, current);

  const forget = () => {
    if (writing.get(key) === current) writing.delete(key);
  };
  current.then(forget, forget);
  return current;
}
