import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Tab } from "@aurora/types";
import { v4 as uuidv4 } from "uuid";
import { useSessionStore } from "../stores/useSessionStore";
import { system } from "./ipc";
import { baseName, pathsEqual } from "./paths";
import { activateTab } from "./tabs";
import { focusWindow, openChildWindow } from "./windows";

export const OPEN_TAB_EVENT = "open-tab";

export const SHOW_PROJECT_EVENT = "show-project";

const LABEL = "gitview";

export interface GitWindowProject {
  projectDir: string;
  /** The label of the window that shows the tabs that are opened from git. */
  opener: string;
}

/** What the git window shows, or null in all other windows. */
let gitWindowProject: GitWindowProject | null = null;

export function setGitWindowProject(project: GitWindowProject) {
  gitWindowProject = project;
}

export type NewTab = Omit<Tab, "id" | "created_at">;

/** Shows the git window for a project. It can be open for another one already. */
export async function openGitViewWindow(projectDir: string) {
  const opener = getCurrentWindow().label;
  if (await focusWindow(LABEL)) {
    await emitTo(LABEL, SHOW_PROJECT_EVENT, { projectDir, opener } satisfies GitWindowProject);
    return;
  }
  await openChildWindow(LABEL, {
    title: "Aurora - git",
    url: `/?${new URLSearchParams({ gitview: "true", projectDir, opener })}`,
    width: 720,
    height: 520,
    minWidth: 500,
    minHeight: 400,
  });
}

const isSameFile = (a?: string, b?: string) => a === b || (a !== undefined && b !== undefined && pathsEqual(a, b));

/** Opens a tab or shows the one that is there already, with the new content. */
export function showTab(tab: NewTab) {
  const { tabs, addTab, updateTab } = useSessionStore.getState();
  const existing = tabs.find(
    (other) =>
      other.type === tab.type &&
      isSameFile(other.filePath, tab.filePath) &&
      other.diffCommitHash === tab.diffCommitHash &&
      // A diff of all files has no path, and then the name tells what it shows.
      (tab.filePath !== undefined || other.name === tab.name),
  );
  if (existing) {
    if (tab.type === "diff") updateTab(existing.id, tab);
    activateTab(existing.id);
    return;
  }
  const id = uuidv4();
  addTab({ ...tab, id, created_at: Date.now() });
  activateTab(id);
}

/** Like `showTab`, but the git window has no tabs, so its opener shows them. */
export async function showTabFromGit(tab: NewTab) {
  if (gitWindowProject) await emitTo(gitWindowProject.opener, OPEN_TAB_EVENT, tab);
  else showTab(tab);
}

/** Opens what the commit `hash` changed in a file. */
export async function showCommitDiff(cwd: string, filePath: string, hash: string) {
  const [diffOldContent, diffNewContent] = await Promise.all([
    system.getGitFileContentAtCommit(cwd, filePath, `${hash}~1`),
    system.getGitFileContentAtCommit(cwd, filePath, hash),
  ]);
  await showTabFromGit({
    type: "diff",
    name: `Diff: ${baseName(filePath)} @ ${hash.slice(0, 7)}`,
    filePath,
    diffOldContent,
    diffNewContent,
    diffCommitHash: hash,
  });
}
