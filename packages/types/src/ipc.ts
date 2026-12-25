// ─── Search in Files ────────────────────────────────────

export interface FileSearchMatch {
  path: string;
  line_number: number;
  column: number;
  line: string;
  match_start: number;
  match_end: number;
}

export interface SearchResult {
  path: string;
  matches: FileSearchMatch[];
}

// ─── UI State (from state.json) ─────────────────────────

export interface SavedTab {
  id: string;
  tab_type: string;
  title: string;
  cwd: string;
  pinned: boolean;
  file_path: string | null;
  shell: string | null;
}

export interface UiState {
  sidebar_collapsed: boolean;
  tab_bar_visible: boolean;
  show_ai_bar: boolean;
  chat_input_open: boolean;
  file_chat_input_open: boolean;
  pinned_tabs: string[];
  section_visibility: Record<string, boolean>;
  open_tabs: SavedTab[];
  active_tab_id: string | null;
  last_project_dir: string | null;
  last_workspace_cwd: string | null;
  checked_branches: Record<string, string[]>;
  dismissed_update_version: string | null;
}
