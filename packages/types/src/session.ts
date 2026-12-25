export type TabType = "terminal" | "file" | "diff" | "git" | "merge";

export interface Tab {
  id: string;
  name: string;
  type: TabType;
  shell?: string;
  cwd?: string;
  filePath?: string;
  dirty?: boolean;
  /** The text in the editor, always with `\n` line endings. */
  fileContent?: string;
  /** The text on disk, as far as the editor knows. */
  savedContent?: string;
  /** What the file on disk uses. */
  lineEnding?: "\n" | "\r\n";
  diffOldContent?: string;
  diffNewContent?: string;
  diffContent?: string;
  diffCommitHash?: string;
  /** The agent session that proposes this diff and waits for an answer. */
  agentSessionId?: string;
  created_at: number;
  pinned?: boolean;
  missing?: boolean;
  everChanged?: boolean;
  streaming?: boolean;
  manuallyRenamed?: boolean;
  scrollToLine?: number;
  scrollToMatchStart?: number;
  scrollToMatchEnd?: number;
  selection?: { startLine: number; endLine: number; text: string } | null;
}

export interface SessionState {
  tabs: Tab[];
  activeTabId: string | null;
}