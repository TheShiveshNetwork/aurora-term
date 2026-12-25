//! These commands are not async: async ones run side by side, and the last
//! request must win. Only the request is made here. Setting up the watcher takes
//! longer and goes on in the background.

use std::path::PathBuf;
use std::sync::Arc;

use aurora_core::AppError;
use aurora_files::FileWatchers;
use tauri::{command, State, WebviewWindow};

use crate::state::AppState;

/// Watch the files that are open in this window, in place of the previous ones.
#[command]
pub fn watch_files(window: WebviewWindow, state: State<'_, AppState>, paths: Vec<PathBuf>) {
    let request = state.file_watchers.request_files(window.label());
    in_background(&state, move |watchers| watchers.watch_files(request, paths));
}

/// Watch the project of this window, in place of the previous one.
#[command]
pub fn watch_directory(window: WebviewWindow, state: State<'_, AppState>, path: PathBuf) {
    let request = state.file_watchers.request_tree(window.label());
    in_background(&state, move |watchers| watchers.watch_tree(request, &path));
}

#[command]
pub fn watch_git(window: WebviewWindow, state: State<'_, AppState>, cwd: String) {
    let request = state.file_watchers.request_repository(window.label(), &cwd);
    in_background(&state, move |watchers| {
        if !aurora_git::is_repo(cwd.as_ref()) {
            return Ok(());
        }
        let (git_dir, common_dir) = aurora_git::git_directories(cwd.as_ref())?;
        watchers.watch_repository(request, &git_dir, &common_dir)
    });
}

#[command]
pub fn unwatch_git(window: WebviewWindow, state: State<'_, AppState>, cwd: String) {
    state.file_watchers.unwatch_repository(window.label(), &cwd);
}

fn in_background(
    state: &AppState,
    work: impl FnOnce(Arc<FileWatchers>) -> Result<(), AppError> + Send + 'static,
) {
    let watchers = state.file_watchers.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(e) = work(watchers) {
            tracing::warn!("{e}");
        }
    });
}
