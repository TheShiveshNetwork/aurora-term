use std::path::PathBuf;

use aurora_core::AppError;
use aurora_git::{BranchInfo, ChangedFile, LogPage, StatusEntry};
use serde::Serialize;
use tauri::{command, AppHandle, Emitter};

use crate::blocking::run_blocking;

/// Payload of the `git-changed` event. Several windows can show a repository, so
/// it goes to all of them.
#[derive(Clone, Serialize)]
pub struct GitChanged {
    pub cwd: String,
    /// What changed: `index`, `refs` or `remote`.
    #[serde(rename = "type")]
    pub kind: &'static str,
}

/// Run a command that changes branches and announce it.
async fn change_refs<T: Send + 'static>(
    app: AppHandle,
    cwd: PathBuf,
    work: impl FnOnce(&PathBuf) -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    run_blocking(move || {
        let result = work(&cwd);
        // A merge or rebase that fails halfway has changed the repository too.
        let changed = GitChanged {
            cwd: cwd.to_string_lossy().into_owned(),
            kind: "refs",
        };
        let _ = app.emit("git-changed", changed);
        result
    })
    .await
}

/// The root of the checkout that `cwd` is in, or nothing outside of a repository.
#[command]
pub async fn git_root(cwd: PathBuf) -> Result<Option<PathBuf>, AppError> {
    run_blocking(move || Ok(aurora_git::root(&cwd).ok())).await
}

#[command]
pub async fn git_current_branch(cwd: PathBuf) -> Result<Option<String>, AppError> {
    run_blocking(move || Ok(aurora_git::current_branch(&cwd))).await
}

#[command]
pub async fn git_log(
    cwd: PathBuf,
    max_count: Option<u32>,
    skip: Option<u32>,
    branches: Vec<String>,
) -> Result<LogPage, AppError> {
    run_blocking(move || aurora_git::log(&cwd, max_count, skip.unwrap_or(0), &branches)).await
}

#[command]
pub async fn git_file_log(cwd: PathBuf, file_path: String) -> Result<LogPage, AppError> {
    run_blocking(move || aurora_git::file_log(&cwd, &file_path)).await
}

#[command]
pub async fn git_file_at_commit(
    cwd: PathBuf,
    file_path: String,
    commit_hash: String,
) -> Result<String, AppError> {
    run_blocking(move || aurora_git::file_at_commit(&cwd, &file_path, &commit_hash)).await
}

#[command]
pub async fn git_commit_files(
    cwd: PathBuf,
    commit_hash: String,
) -> Result<Vec<ChangedFile>, AppError> {
    run_blocking(move || aurora_git::commit_files(&cwd, &commit_hash)).await
}

#[command]
pub async fn git_status(cwd: PathBuf) -> Result<Vec<StatusEntry>, AppError> {
    run_blocking(move || aurora_git::status(&cwd)).await
}

#[command]
pub async fn git_diff_unstaged(cwd: PathBuf, path: Option<String>) -> Result<String, AppError> {
    run_blocking(move || aurora_git::unstaged_diff(&cwd, path.as_deref())).await
}

#[command]
pub async fn git_diff_staged(cwd: PathBuf, path: Option<String>) -> Result<String, AppError> {
    run_blocking(move || aurora_git::staged_diff(&cwd, path.as_deref())).await
}

#[command]
pub async fn git_add(cwd: PathBuf, paths: Vec<String>) -> Result<(), AppError> {
    run_blocking(move || aurora_git::add(&cwd, &paths)).await
}

#[command]
pub async fn git_reset(cwd: PathBuf, paths: Vec<String>) -> Result<(), AppError> {
    run_blocking(move || aurora_git::reset(&cwd, &paths)).await
}

#[command]
pub async fn git_restore(cwd: PathBuf, paths: Vec<String>) -> Result<(), AppError> {
    run_blocking(move || aurora_git::restore(&cwd, &paths)).await
}

#[command]
pub async fn git_clean(cwd: PathBuf, paths: Vec<String>) -> Result<(), AppError> {
    run_blocking(move || aurora_git::clean(&cwd, &paths)).await
}

#[command]
pub async fn git_commit(cwd: PathBuf, message: String) -> Result<String, AppError> {
    run_blocking(move || aurora_git::commit(&cwd, &message)).await
}

#[command]
pub async fn git_push(cwd: PathBuf, remote: String, branch: String) -> Result<String, AppError> {
    run_blocking(move || aurora_git::push(&cwd, &remote, &branch)).await
}

#[command]
pub async fn git_pull(
    app: AppHandle,
    cwd: PathBuf,
    remote: String,
    branch: String,
) -> Result<String, AppError> {
    change_refs(app, cwd, move |cwd| aurora_git::pull(cwd, &remote, &branch)).await
}

#[command]
pub async fn git_fetch_prune(cwd: PathBuf) -> Result<(), AppError> {
    run_blocking(move || aurora_git::fetch_prune(&cwd)).await
}

#[command]
pub async fn git_checkout(app: AppHandle, cwd: PathBuf, branch: String) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| aurora_git::checkout(cwd, &branch)).await
}

#[command]
pub async fn git_merge(app: AppHandle, cwd: PathBuf, branch: String) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| aurora_git::merge(cwd, &branch)).await
}

#[command]
pub async fn git_rebase(app: AppHandle, cwd: PathBuf, upstream: String) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| aurora_git::rebase(cwd, &upstream)).await
}

#[command]
pub async fn git_branch_list(cwd: PathBuf) -> Result<Vec<BranchInfo>, AppError> {
    run_blocking(move || aurora_git::list_branches(&cwd)).await
}

#[command]
pub async fn git_branch_create(
    app: AppHandle,
    cwd: PathBuf,
    name: String,
    start_point: Option<String>,
) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| {
        aurora_git::create_branch(cwd, &name, start_point.as_deref())
    })
    .await
}

#[command]
pub async fn git_branch_rename(
    app: AppHandle,
    cwd: PathBuf,
    name: String,
    new_name: String,
) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| {
        aurora_git::rename_branch(cwd, &name, &new_name)
    })
    .await
}

/// `name` is a remote-tracking branch such as `origin/feature`.
#[command]
pub async fn git_remote_branch_rename(
    app: AppHandle,
    cwd: PathBuf,
    name: String,
    new_name: String,
) -> Result<(), AppError> {
    change_refs(app, cwd, move |cwd| {
        aurora_git::rename_remote_branch(cwd, &name, &new_name)
    })
    .await
}

#[command]
pub async fn git_branch_delete(
    app: AppHandle,
    cwd: PathBuf,
    branch: String,
    force: Option<bool>,
) -> Result<(), AppError> {
    let force = force.unwrap_or(false);
    change_refs(app, cwd, move |cwd| {
        aurora_git::delete_branch(cwd, &branch, force)
    })
    .await
}
