use std::collections::HashMap;
use std::path::Path;

use aurora_config::{SavedTab, UiState};
use aurora_core::AppError;
use tauri::{command, AppHandle, Emitter, State};

use crate::state::AppState;

#[command]
pub async fn state_get(state: State<'_, AppState>) -> Result<UiState, AppError> {
    Ok(state.ui_state.lock().await.state().clone())
}

#[command]
pub async fn state_update_sidebar(
    state: State<'_, AppState>,
    collapsed: bool,
    visible: bool,
    show_ai_bar: bool,
    chat_input_open: bool,
    file_chat_input_open: bool,
) -> Result<(), AppError> {
    state.ui_state.lock().await.update(|ui| {
        ui.sidebar_collapsed = collapsed;
        ui.tab_bar_visible = visible;
        ui.show_ai_bar = show_ai_bar;
        ui.chat_input_open = chat_input_open;
        ui.file_chat_input_open = file_chat_input_open;
    })
}

#[command]
pub async fn state_update_pinned_tabs(
    state: State<'_, AppState>,
    pinned: Vec<String>,
) -> Result<(), AppError> {
    let mut ui_state = state.ui_state.lock().await;
    ui_state.update(|ui| ui.pinned_tabs = pinned)
}

#[command]
pub async fn state_update_section_visibility(
    state: State<'_, AppState>,
    sections: HashMap<String, bool>,
) -> Result<(), AppError> {
    let mut ui_state = state.ui_state.lock().await;
    ui_state.update(|ui| ui.section_visibility = sections)
}

#[command]
pub async fn state_update_tabs(
    state: State<'_, AppState>,
    tabs: Vec<SavedTab>,
    active_id: Option<String>,
) -> Result<(), AppError> {
    state.ui_state.lock().await.update(|ui| {
        ui.open_tabs = tabs;
        ui.active_tab_id = active_id;
    })
}

/// Remember the open project and apply its config.
#[command]
pub async fn state_set_project_dir(
    app: AppHandle,
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<(), AppError> {
    {
        let mut manager = state.config_manager.lock().await;
        let merged = manager.set_project_dir(path.as_deref().map(Path::new))?;
        let mut config = state.config.write().await;
        if *config != merged {
            *config = merged.clone();
            let _ = app.emit("config_changed", merged);
        }
    }
    let mut ui_state = state.ui_state.lock().await;
    ui_state.update(|ui| ui.last_project_dir = path)
}

#[command]
pub async fn state_set_workspace_cwd(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<(), AppError> {
    let mut ui_state = state.ui_state.lock().await;
    ui_state.update(|ui| ui.last_workspace_cwd = path)
}

#[command]
pub async fn state_update_checked_branches(
    state: State<'_, AppState>,
    project_dir: String,
    branches: Vec<String>,
) -> Result<(), AppError> {
    state.ui_state.lock().await.update(|ui| {
        ui.checked_branches.insert(project_dir, branches);
    })
}
