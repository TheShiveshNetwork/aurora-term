use std::collections::HashMap;

use aurora_core::AppError;
use aurora_pty::SpawnOptions;
use tauri::{command, Manager, State, WebviewWindow};

use crate::blocking::run_blocking;
use crate::state::AppState;

#[command]
pub async fn pty_spawn(
    window: WebviewWindow,
    state: State<'_, AppState>,
    shell: String,
    args: Vec<String>,
    env: HashMap<String, String>,
    cwd: Option<String>,
    session_id: Option<String>,
) -> Result<String, AppError> {
    let session_id = session_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let options = SpawnOptions {
        owner: window.label().to_string(),
        shell,
        args,
        env,
        cwd,
    };
    let manager = state.pty_manager.clone();
    run_blocking(move || {
        manager.spawn(session_id.clone(), options)?;
        if window.get_webview_window(window.label()).is_none() {
            // It was closed meanwhile, so nothing else would end the shell.
            manager.kill(&session_id)?;
        }
        Ok(session_id)
    })
    .await
}

/// Not async, because async commands run side by side and could swap
/// keystrokes. Writing only queues the input.
#[command]
pub fn pty_write(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<(), AppError> {
    state.pty_manager.write(&session_id, data)
}

/// Not async for the same reason: the last size must win.
#[command]
pub fn pty_resize(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), AppError> {
    state.pty_manager.resize(&session_id, cols, rows)
}

#[command]
pub async fn pty_kill(state: State<'_, AppState>, session_id: String) -> Result<(), AppError> {
    let manager = state.pty_manager.clone();
    run_blocking(move || manager.kill(&session_id)).await
}
