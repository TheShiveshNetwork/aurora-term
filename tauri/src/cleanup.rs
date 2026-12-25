use std::time::Duration;

use aurora_commands::AppState;
use tauri::{AppHandle, Manager};

const STOP_TIMEOUT: Duration = Duration::from_secs(5);

/// Stop what only a closed window was using.
pub(crate) fn release_window(app: &AppHandle, label: &str) {
    let state = app.state::<AppState>();
    let pty_manager = state.pty_manager.clone();
    let file_watchers = state.file_watchers.clone();
    let lsp_manager = state.lsp_manager.clone();
    lsp_manager.stop_owned_by(label);
    let label = label.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        file_watchers.remove_owner(&label);
        pty_manager.kill_owned_by(&label);
    });
}

/// Stop the processes that all windows share, and wait for it: what still runs
/// when the app ends would keep its files locked against an update.
pub(crate) fn stop_processes(app: &AppHandle) {
    let state = app.state::<AppState>();
    tauri::async_runtime::block_on(async {
        let stopped = async { tokio::join!(state.sidecar.stop(), state.lsp_manager.stop_all()) };
        if tokio::time::timeout(STOP_TIMEOUT, stopped).await.is_err() {
            tracing::warn!("Some background processes did not stop in time");
        }
    });
}
