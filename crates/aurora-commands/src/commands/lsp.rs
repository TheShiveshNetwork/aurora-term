use std::path::PathBuf;

use aurora_core::AppError;
use tauri::{command, Manager, State, WebviewWindow};

use crate::blocking::run_blocking;
use crate::state::AppState;

/// Install the server for a language if needed and start it for the project at
/// `root`, or for the folder of `file_path` when no project is open. Returns the
/// key that addresses the server.
#[command]
pub async fn lsp_ensure_and_start(
    window: WebviewWindow,
    state: State<'_, AppState>,
    language_id: String,
    root: PathBuf,
    file_path: PathBuf,
) -> Result<String, AppError> {
    let command = state.lsp_installer.ensure_installed(&language_id).await?;
    let root = if root.as_os_str().is_empty() {
        file_path
            .parent()
            .ok_or_else(|| AppError::Lsp(format!("Invalid path: {}", file_path.display())))?
            .to_path_buf()
    } else {
        root
    };

    let manager = state.lsp_manager.clone();
    let owner = window.label().to_string();
    let server_key =
        run_blocking(move || manager.start(&owner, &language_id, &root, &command)).await?;
    // An installation takes long enough for the window to be closed meanwhile.
    if window.get_webview_window(window.label()).is_none() {
        state.lsp_manager.stop_owned_by(window.label());
    }
    Ok(server_key)
}

#[command]
pub async fn lsp_send(
    state: State<'_, AppState>,
    server_key: String,
    message: String,
) -> Result<(), AppError> {
    state.lsp_manager.send(&server_key, &message).await
}
