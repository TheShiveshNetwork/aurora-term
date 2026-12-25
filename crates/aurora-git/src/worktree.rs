use std::path::Path;

use aurora_core::AppError;

use crate::command::{exec, require_name, root, with_paths};

pub fn add(cwd: &Path, paths: &[String]) -> Result<(), AppError> {
    exec(&root(cwd)?, &with_paths(&["add"], paths)).map(drop)
}

pub fn reset(cwd: &Path, paths: &[String]) -> Result<(), AppError> {
    exec(&root(cwd)?, &with_paths(&["reset"], paths)).map(drop)
}

pub fn restore(cwd: &Path, paths: &[String]) -> Result<(), AppError> {
    exec(&root(cwd)?, &with_paths(&["restore"], paths)).map(drop)
}

pub fn clean(cwd: &Path, paths: &[String]) -> Result<(), AppError> {
    // Without a path git would clean the entire repository.
    if paths.is_empty() {
        return Ok(());
    }
    exec(&root(cwd)?, &with_paths(&["clean", "-fd"], paths)).map(drop)
}

/// Commit the index and return the short hash of the new commit.
pub fn commit(cwd: &Path, message: &str) -> Result<String, AppError> {
    exec(cwd, &["commit", "-m", message])?;
    let hash = exec(cwd, &["rev-parse", "--short", "HEAD"])?;
    Ok(hash.trim().to_string())
}

pub fn push(cwd: &Path, remote: &str, branch: &str) -> Result<String, AppError> {
    let output = exec(cwd, &["push", require_name(remote)?, require_name(branch)?])?;
    Ok(output.trim().to_string())
}

pub fn pull(cwd: &Path, remote: &str, branch: &str) -> Result<String, AppError> {
    let output = exec(cwd, &["pull", require_name(remote)?, require_name(branch)?])?;
    Ok(output.trim().to_string())
}

/// Fetch and drop remote-tracking refs that no longer exist upstream.
pub fn fetch_prune(cwd: &Path) -> Result<(), AppError> {
    exec(cwd, &["fetch", "--prune", "--quiet"]).map(drop)
}
