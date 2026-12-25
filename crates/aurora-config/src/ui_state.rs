use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use aurora_core::AppError;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedTab {
    pub id: String,
    pub tab_type: String,
    pub title: String,
    pub cwd: String,
    pub pinned: bool,
    pub file_path: Option<String>,
    pub shell: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct UiState {
    pub sidebar_collapsed: bool,
    pub tab_bar_visible: bool,
    pub show_ai_bar: bool,
    pub chat_input_open: bool,
    pub file_chat_input_open: bool,
    pub pinned_tabs: Vec<String>,
    pub section_visibility: HashMap<String, bool>,
    pub open_tabs: Vec<SavedTab>,
    pub active_tab_id: Option<String>,
    pub last_project_dir: Option<String>,
    pub last_workspace_cwd: Option<String>,
    pub checked_branches: HashMap<String, Vec<String>>,
    pub dismissed_update_version: Option<String>,
}

impl Default for UiState {
    fn default() -> Self {
        Self {
            sidebar_collapsed: false,
            tab_bar_visible: true,
            show_ai_bar: false,
            chat_input_open: false,
            file_chat_input_open: false,
            pinned_tabs: Vec::new(),
            section_visibility: HashMap::from([
                ("folders".to_string(), true),
                ("open_tabs".to_string(), true),
                ("outline".to_string(), false),
                ("timeline".to_string(), false),
                ("git".to_string(), false),
            ]),
            open_tabs: Vec::new(),
            active_tab_id: None,
            last_project_dir: None,
            last_workspace_cwd: None,
            checked_branches: HashMap::new(),
            dismissed_update_version: None,
        }
    }
}

pub struct UiStateManager {
    path: PathBuf,
    state: UiState,
}

impl UiStateManager {
    /// Load `state.json` from `state_dir`. UI state is disposable, so a missing
    /// or unreadable file starts from the defaults.
    pub fn load(state_dir: &Path) -> Self {
        let path = state_dir.join("state.json");
        let state = match fs::read_to_string(&path) {
            Ok(content) => serde_json::from_str(&content).unwrap_or_else(|e| {
                tracing::error!("Failed to parse {}: {e}", path.display());
                UiState::default()
            }),
            Err(e) => {
                if e.kind() != std::io::ErrorKind::NotFound {
                    tracing::error!("Failed to read {}: {e}", path.display());
                }
                UiState::default()
            }
        };
        Self { path, state }
    }

    pub fn state(&self) -> &UiState {
        &self.state
    }

    /// Apply `change` and persist the result.
    pub fn update(&mut self, change: impl FnOnce(&mut UiState)) -> Result<(), AppError> {
        change(&mut self.state);
        crate::storage::write_json(&self.path, &self.state)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_survive_a_reload() {
        let dir = tempfile::tempdir().unwrap();
        UiStateManager::load(dir.path())
            .update(|state| state.active_tab_id = Some("tab".to_string()))
            .unwrap();

        let reloaded = UiStateManager::load(dir.path());
        assert_eq!(reloaded.state().active_tab_id.as_deref(), Some("tab"));
    }

    #[test]
    fn corrupt_state_falls_back_to_defaults() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("state.json"), "{ broken").unwrap();
        assert!(UiStateManager::load(dir.path()).state().tab_bar_visible);
    }
}
