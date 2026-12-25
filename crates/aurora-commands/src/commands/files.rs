use std::path::{Path, PathBuf};

use aurora_core::types::search::SearchResult;
use aurora_core::AppError;
use aurora_files::{FileNode, SearchOptions};
use serde::Serialize;
use tauri::{command, AppHandle, Emitter};

use crate::blocking::run_blocking;

/// Payload of the `file-renamed` event.
#[derive(Clone, Serialize)]
pub struct RenamedFile {
    pub old_path: String,
    pub new_path: String,
}

#[command]
pub async fn read_dir(path: PathBuf) -> Result<Vec<FileNode>, AppError> {
    run_blocking(move || aurora_files::list_directory(&path)).await
}

#[command]
pub async fn search_files(root: PathBuf, query: String) -> Result<Vec<FileNode>, AppError> {
    run_blocking(move || Ok(aurora_files::find_by_name(&root, &query))).await
}

#[command]
pub async fn search_in_files(
    root: PathBuf,
    query: String,
    include_patterns: Vec<String>,
    exclude_patterns: Vec<String>,
    case_sensitive: bool,
    max_results: usize,
) -> Result<Vec<SearchResult>, AppError> {
    let options = SearchOptions {
        include_patterns,
        exclude_patterns,
        case_sensitive,
        max_results,
    };
    run_blocking(move || aurora_files::search_contents(&root, &query, &options)).await
}

#[command]
pub async fn read_file_content(path: PathBuf) -> Result<String, AppError> {
    run_blocking(move || aurora_files::read_text(&path)).await
}

#[command]
pub async fn read_file_base64(path: PathBuf) -> Result<String, AppError> {
    run_blocking(move || aurora_files::read_base64(&path)).await
}

#[command]
pub async fn write_file_content(path: PathBuf, content: String) -> Result<(), AppError> {
    run_blocking(move || aurora_files::write_text(&path, &content)).await
}

#[command]
pub async fn path_exists(path: PathBuf) -> Result<bool, AppError> {
    run_blocking(move || Ok(path.exists())).await
}

#[command]
pub async fn create_path(
    parent_dir: PathBuf,
    name: String,
    is_dir: bool,
) -> Result<String, AppError> {
    run_blocking(move || {
        aurora_files::create(&parent_dir, &name, is_dir).map(|path| to_text(&path))
    })
    .await
}

#[command]
pub async fn delete_path(path: PathBuf) -> Result<(), AppError> {
    run_blocking(move || aurora_files::delete(&path)).await
}

#[command]
pub async fn copy_path(
    source: PathBuf,
    target_dir: PathBuf,
    replace: bool,
) -> Result<String, AppError> {
    run_blocking(move || {
        aurora_files::copy(&source, &target_dir, replace).map(|path| to_text(&path))
    })
    .await
}

#[command]
pub async fn rename_path(
    app: AppHandle,
    old_path: PathBuf,
    new_name: String,
) -> Result<String, AppError> {
    run_blocking(move || {
        let new_path = aurora_files::rename(&old_path, &new_name)?;
        Ok(announce_rename(&app, &old_path, &new_path))
    })
    .await
}

#[command]
pub async fn move_path(
    app: AppHandle,
    source: PathBuf,
    target_dir: PathBuf,
    replace: bool,
) -> Result<String, AppError> {
    run_blocking(move || {
        let new_path = aurora_files::move_to(&source, &target_dir, replace)?;
        Ok(announce_rename(&app, &source, &new_path))
    })
    .await
}

#[command]
pub async fn select_folder() -> Option<String> {
    let dialog = rfd::AsyncFileDialog::new().set_title("Open Folder");
    let folder = dialog.pick_folder().await?;
    Some(to_text(folder.path()))
}

#[command]
pub async fn select_file() -> Option<String> {
    let dialog = rfd::AsyncFileDialog::new().set_title("Open File");
    let file = dialog.pick_file().await?;
    Some(to_text(file.path()))
}

/// Any window can have the file open, so all of them are told.
fn announce_rename(app: &AppHandle, old_path: &Path, new_path: &Path) -> String {
    let renamed = RenamedFile {
        old_path: to_text(old_path),
        new_path: to_text(new_path),
    };
    let _ = app.emit("file-renamed", &renamed);
    renamed.new_path
}

fn to_text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}
