import { invoke } from "@tauri-apps/api/core";
import type {
  ProviderName,
  UiState,
  SavedTab,
  ModelInfo,
  SearchResult,
  AgentMessageRecord,
  AgentPruneOptions,
  AgentPruneReport,
  AgentSessionHydration,
  AgentSessionPatch,
  AgentSessionRecord,
} from "@aurora/types";

// ─── Config types mirrored from Rust side ────────────────────────────────
interface TerminalConfig {
  shell: string;
  font_size: number;
  scrollback: number;
  theme: string;
  cursor_style: string;
  cursor_blink: boolean;
  restore_tabs: boolean;
}

interface AiConfig {
  active_provider: string;
  auto_explain: boolean;
  context_lines: number;
  require_review_for_commands: boolean;
  require_review_for_writes: boolean;
  anthropic: ProviderConfig;
  openai: ProviderConfig;
  gemini: ProviderConfig;
  nvidia: ProviderConfig;
  ollama: ProviderConfig;
  groq: ProviderConfig;
}

export interface ProviderConfig {
  enabled: boolean;
  fast_model: string;
  balanced_model: string;
  powerful_model: string;
  selected_model: string | null;
  base_url: string | null;
}

export interface KeybindingsConfig {
  mode: string;
  open_palette: string;
  open_ai_bar: string;
  new_tab: string;
  close_tab: string;
  split_h: string;
  split_v: string;
  overrides: Record<string, string>;
}

interface AppearanceConfig {
  compact_ui: boolean;
  show_statusbar: boolean;
  blur_sidebar: boolean;
}

interface EditorConfig {
  theme: string;
  show_minimap: boolean;
  git_gui_mode: string;
  word_wrap: boolean;
  ai_live_suggestions: boolean;
  indent_markers: boolean;
  lsp_enabled: boolean;
  sticky_scroll: boolean;
  font_size: number;
}

interface CloudConfig {
  auto_sync: boolean;
  synced: boolean;
}

interface UpdatesConfig {
  enabled: boolean;
  check_interval_hours: number;
}

export interface AppConfig {
  terminal: TerminalConfig;
  ai: AiConfig;
  keybindings: KeybindingsConfig;
  appearance: AppearanceConfig;
  editor: EditorConfig;
  cloud: CloudConfig;
  updates: UpdatesConfig;
}

export const pty = {
  spawn: (shell: string, args: string[], env: Record<string, string>, cwd?: string, sessionId?: string) =>
    invoke<string>("pty_spawn", { shell, args, env, cwd, sessionId }),

  write: (sessionId: string, data: string) =>
    invoke<void>("pty_write", { sessionId, data }),

  resize: (sessionId: string, cols: number, rows: number) =>
    invoke<void>("pty_resize", { sessionId, cols, rows }),

  kill: (sessionId: string) =>
    invoke<void>("pty_kill", { sessionId }),
};

export const ai = {
  saveApiKey: (provider: ProviderName, key: string) =>
    invoke<void>("ai_save_api_key", { provider, key }),

  deleteApiKey: (provider: ProviderName) =>
    invoke<void>("ai_delete_api_key", { provider }),

  getProviderStatus: () =>
    invoke<Record<ProviderName, boolean>>("ai_provider_status"),

  fetchModels: (provider: ProviderName) =>
    invoke<ModelInfo[]>("ai_fetch_models", { provider }),

  inlineComplete: (contextBefore: string, language: string, workspace: string) =>
    invoke<{ status: string; completion?: string }>("ai_inline_complete", {
      contextBefore,
      language,
      workspace,
    }),
};

export const config = {
  get: () => invoke<AppConfig>("config_get"),
  saveGlobal: (appConfig: AppConfig) => invoke<void>("config_save_global", { config: appConfig }),
  /** For a config from the cloud. Rust checks its shape. */
  saveDownloaded: (payload: unknown) => invoke<void>("config_save_global", { config: payload }),
};

export const state = {
  get: () => invoke<UiState>("state_get"),
  updateSidebar: (collapsed: boolean, visible: boolean, showAiBar: boolean, chatInputOpen: boolean, fileChatInputOpen: boolean) =>
    invoke<void>("state_update_sidebar", { collapsed, visible, showAiBar, chatInputOpen, fileChatInputOpen }),
  updatePinnedTabs: (pinned: string[]) =>
    invoke<void>("state_update_pinned_tabs", { pinned }),
  updateSectionVisibility: (sections: Record<string, boolean>) =>
    invoke<void>("state_update_section_visibility", { sections }),
  updateTabs: (tabs: SavedTab[], activeId: string | null) =>
    invoke<void>("state_update_tabs", { tabs, activeId }),
  setProjectDir: (path: string | null) =>
    invoke<void>("state_set_project_dir", { path }),
  setWorkspaceCwd: (path: string | null) =>
    invoke<void>("state_set_workspace_cwd", { path }),
  updateCheckedBranches: (projectDir: string, branches: string[]) =>
    invoke<void>("state_update_checked_branches", { projectDir, branches }),
};

/** Payload of `ui_state_changed`, which the settings window sends. */
export interface UiStateChange {
  sidebarCollapsed: boolean;
  showAiBar: boolean;
  chatInputOpen: boolean;
  fileChatInputOpen: boolean;
  tabBarVisible: boolean;
}

export interface AuthStatus {
  signed_in: boolean;
  email: string | null;
  username?: string | null;
}

type UpdateStatus = "available" | "up_to_date" | "disabled" | "failed";

export interface UpdateInfo {
  status: UpdateStatus;
  available: boolean;
  current_version: string;
  latest_version: string;
  url: string | null;
  download_url: string | null;
  notes: string | null;
  published_at: string | null;
  dismissed: boolean;
}

export const update = {
  check: () => invoke<UpdateInfo>("update_check"),
  dismiss: (version: string) => invoke<void>("update_dismiss", { version }),
  install: () => invoke<void>("update_install"),
};

export interface FileNode {
  name: string;
  path: string;
  is_dir: boolean;
  is_gitignored?: boolean;
  children?: FileNode[];
}

interface SystemInfo {
  ram_used_mb: number;
  ram_total_mb: number;
}

/** The model writes these, so nothing about them is certain. */
export interface AgentToolArgs {
  command?: string;
  explanation?: string;
  path?: string;
  content?: string;
  search?: string;
  replace?: string;
  question?: string;
}

/** What the agent wants next. */
export type AgentStepResult =
  | { status: "completed" | "error"; message?: string | null }
  | { status: "executing"; command?: string | null; explanation?: string | null; message?: string | null }
  | {
      status: "requires_approval";
      run_id: string;
      tool_call_id?: string | null;
      tool_name: string;
      args?: AgentToolArgs;
      message?: string | null;
    };

/** What a tool gets back after the user approved it. */
export interface AgentToolResult {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  answer?: string;
}

interface AgentBtwResult {
  status: string;
  message?: string;
}

interface AgentTranscribeResult {
  status: string;
  text?: string | null;
  message?: string | null;
}

interface AgentSessionTitleResult {
  status: string;
  title?: string | null;
}

export interface AgentSkillInfo {
  name: string;
  path: string;
  source: "project" | "global";
  description?: string;
}

export interface AgentMcpInfo {
  name: string;
  type: string;
  command?: string;
  args?: string[];
  url?: string;
  description?: string;
  source: "project" | "global";
}

interface AgentSkillsResult {
  status: string;
  project: AgentSkillInfo[];
  global: AgentSkillInfo[];
  total: number;
}

interface AgentMcpResult {
  status: string;
  project: AgentMcpInfo[];
  global: AgentMcpInfo[];
  total: number;
}

interface AgentFileContextResult {
  status: string;
  context?: string;
  message?: string;
}

export interface GitCommit {
  hash: string;
  parents: string[];
  author: string;
  date: string;
  message: string;
}

export interface GitRef {
  name: string;
  commit_hash: string;
}

export interface GitLogResult {
  commits: GitCommit[];
  branches: GitRef[];
  tags: GitRef[];
  current_branch: string | null;
  has_more: boolean;
}

export interface ChangedFile {
  status: string;
  file_path: string;
}

export interface GitStatusEntry {
  path: string;
  x: string;
  y: string;
}

export interface GitBranchInfo {
  name: string;
  current: boolean;
  /** Whether this is a remote-tracking branch such as `origin/main`. */
  is_remote: boolean;
  /** The upstream of a local branch. */
  remote: string | null;
  ahead: number;
  behind: number;
  commit_hash: string;
}

export const system = {
  getSystemInfo: () =>
    invoke<SystemInfo>("get_system_info"),
  readDir: (path: string) =>
    invoke<FileNode[]>("read_dir", { path }),
  searchFiles: (root: string, query: string) =>
    invoke<FileNode[]>("search_files", { root, query }),
  searchInFiles: (
    root: string,
    query: string,
    includePatterns: string[],
    excludePatterns: string[],
    caseSensitive: boolean,
  ) => invoke<SearchResult[]>("search_in_files", { root, query, includePatterns, excludePatterns, caseSensitive, maxResults: 2000 }),
  readFileContent: (path: string) =>
    invoke<string>("read_file_content", { path }),
  readFileBase64: (path: string) =>
    invoke<string>("read_file_base64", { path }),
  writeFileContent: (path: string, content: string) =>
    invoke<void>("write_file_content", { path, content }),
  selectFolder: () =>
    invoke<string | null>("select_folder"),
  selectFile: () =>
    invoke<string | null>("select_file"),
  deletePath: (path: string) =>
    invoke<void>("delete_path", { path }),
  renamePath: (oldPath: string, newName: string) =>
    invoke<string>("rename_path", { oldPath, newName }),
  copyPath: (source: string, targetDir: string, replace: boolean) =>
    invoke<string>("copy_path", { source, targetDir, replace }),
  movePath: (source: string, targetDir: string, replace: boolean) =>
    invoke<string>("move_path", { source, targetDir, replace }),
  createPath: (parentDir: string, name: string, isDir: boolean) =>
    invoke<string>("create_path", { parentDir, name, isDir }),
  pathExists: (path: string) =>
    invoke<boolean>("path_exists", { path }),
  watchDirectory: (path: string) =>
    invoke<void>("watch_directory", { path }),
  watchFiles: (paths: string[]) =>
    invoke<void>("watch_files", { paths }),
  watchGit: (cwd: string) =>
    invoke<void>("watch_git", { cwd }),
  unwatchGit: (cwd: string) =>
    invoke<void>("unwatch_git", { cwd }),
  readShellHistory: () =>
    invoke<string[]>("read_shell_history"),
  agentPlanStep: (request: {
    session_id: string;
    /** Only on the first step. */
    goal: string | null;
    /** The result of the command that the agent asked for in the previous step. */
    last_output: string | null;
    exit_code: number | null;
    agent_type: string;
    mode: string;
    /** The folder that relative paths belong to. */
    workspace?: string;
    model?: string;
    file_context?: string;
  }) => invoke<AgentStepResult>("agent_plan_step", { request }),
  agentUpdateSettings: (config: AppConfig) =>
    invoke<void>("agent_update_settings", { config }),
  agentApproveTool: (request: {
    agent_type: string;
    mode: string;
    /** The folder that relative paths belong to. */
    workspace?: string;
    session_id: string;
    model?: string;
    runId: string;
    toolCallId?: string | null;
    resumeData: AgentToolResult;
  }) => invoke<AgentStepResult>("agent_approve_tool", { request }),
  agentDeclineTool: (request: {
    agent_type: string;
    mode: string;
    /** The folder that relative paths belong to. */
    workspace?: string;
    session_id: string;
    model?: string;
    runId: string;
    toolCallId?: string | null;
    /** Tells the agent why. */
    feedback?: string;
  }) => invoke<AgentStepResult>("agent_decline_tool", { request }),
  agentGetThinking: (thread: string) =>
    invoke<{ status: string; planning: string; conclusion: string }>("agent_get_thinking", { thread }),
  agentStopRun: (threadId: string) =>
    invoke<void>("agent_stop_run", { threadId }),
  agentClearThread: (threadId: string) =>
    invoke<void>("agent_clear_thread", { threadId }),
  agentBtw: (
    message: string,
    workspace: string,
    model?: string
  ) =>
    invoke<AgentBtwResult>("agent_btw", {
      request: { message, workspace, model },
    }),
  agentTranscribe: (audioBase64: string, mimeType: string) =>
    invoke<AgentTranscribeResult>("agent_transcribe", {
      request: { audio_base64: audioBase64, mime_type: mimeType },
    }),
  agentSkills: (cwd?: string) =>
    invoke<AgentSkillsResult>("agent_skills", { cwd }),
  agentMcp: (cwd?: string) =>
    invoke<AgentMcpResult>("agent_mcp", { cwd }),
  agentFileContext: (
    paths: string[],
    cwd?: string,
    previewChars?: number,
    selection?: { path: string; startLine: number; endLine: number; text: string } | null
  ) =>
    invoke<AgentFileContextResult>("agent_file_context", {
      request: { paths, cwd, preview_chars: previewChars, selection },
    }),
  revealInExplorer: (path: string) =>
    invoke<void>("plugin:opener|reveal_item_in_dir", { paths: [path] }),
  openExternalUrl: (url: string) =>
    invoke<void>("plugin:opener|open_url", { url }),
  gitCurrentBranch: (cwd: string) =>
    invoke<string | null>("git_current_branch", { cwd }),
  getGitLog: (cwd: string, maxCount?: number, skip?: number, branchNames?: string[]) =>
    invoke<GitLogResult>("git_log", { cwd, maxCount, skip, branches: branchNames ?? [] }),
  getGitFileLog: (cwd: string, filePath: string) =>
    invoke<GitLogResult>("git_file_log", { cwd, filePath }),
  getGitFileContentAtCommit: (cwd: string, filePath: string, commitHash: string) =>
    invoke<string>("git_file_at_commit", { cwd, filePath, commitHash }),
  getGitCommitFiles: (cwd: string, commitHash: string) =>
    invoke<ChangedFile[]>("git_commit_files", { cwd, commitHash }),
  getAvailableCommands: () =>
    invoke<string[]>("get_available_commands"),
  gitStatus: (cwd: string) =>
    invoke<GitStatusEntry[]>("git_status", { cwd }),
  gitAdd: (cwd: string, paths: string[]) =>
    invoke<void>("git_add", { cwd, paths }),
  gitReset: (cwd: string, paths: string[]) =>
    invoke<void>("git_reset", { cwd, paths }),
  gitRestore: (cwd: string, paths: string[]) =>
    invoke<void>("git_restore", { cwd, paths }),
  gitClean: (cwd: string, paths: string[]) =>
    invoke<void>("git_clean", { cwd, paths }),
  gitCommit: (cwd: string, message: string) =>
    invoke<string>("git_commit", { cwd, message }),
  gitPush: (cwd: string, remote: string, branch: string) =>
    invoke<string>("git_push", { cwd, remote, branch }),
  gitPull: (cwd: string, remote: string, branch: string) =>
    invoke<string>("git_pull", { cwd, remote, branch }),
  gitCheckout: (cwd: string, branch: string) =>
    invoke<void>("git_checkout", { cwd, branch }),
  gitBranchCreate: (cwd: string, name: string, startPoint?: string) =>
    invoke<void>("git_branch_create", { cwd, name, startPoint }),
  gitBranchDelete: (cwd: string, branch: string, force?: boolean) =>
    invoke<void>("git_branch_delete", { cwd, branch, force }),
  gitBranchList: (cwd: string) =>
    invoke<GitBranchInfo[]>("git_branch_list", { cwd }),
  gitFetchPrune: (cwd: string) =>
    invoke<void>("git_fetch_prune", { cwd }),
  gitDiffUnstaged: (cwd: string, path?: string) =>
    invoke<string>("git_diff_unstaged", { cwd, path }),
  gitDiffStaged: (cwd: string, path?: string) =>
    invoke<string>("git_diff_staged", { cwd, path }),
  gitMerge: (cwd: string, branch: string) =>
    invoke<void>("git_merge", { cwd, branch }),
  gitRebase: (cwd: string, upstream: string) =>
    invoke<void>("git_rebase", { cwd, upstream }),
  gitBranchRename: (cwd: string, name: string, newName: string) =>
    invoke<void>("git_branch_rename", { cwd, name, newName }),
  /** `name` is a remote-tracking branch such as `origin/feature`. */
  gitRemoteBranchRename: (cwd: string, name: string, newName: string) =>
    invoke<void>("git_remote_branch_rename", { cwd, name, newName }),
  gitRoot: (cwd: string) =>
    invoke<string | null>("git_root", { cwd }),
};

export const agentSessions = {
  hydrate: (path: string, label?: string) =>
    invoke<AgentSessionHydration>("agent_session_hydrate", { path, label }),
  upsert: (patch: AgentSessionPatch) =>
    invoke<AgentSessionRecord>("agent_session_upsert", { patch }),
  rename: (id: string, title: string) =>
    invoke<void>("agent_session_rename", { id, title }),
  replaceMessages: (sessionId: string, messages: AgentMessageRecord[]) =>
    invoke<void>("agent_session_replace_messages", { sessionId, messages }),
  remove: (id: string) => invoke<void>("agent_session_delete", { id }),
  prune: (options: AgentPruneOptions = {}) =>
    invoke<AgentPruneReport>("agent_session_prune", { policy: options }),
  generateTitle: (goal: string, model?: string) =>
    invoke<AgentSessionTitleResult>("agent_session_title", {
      request: { goal, model },
    }),
};
