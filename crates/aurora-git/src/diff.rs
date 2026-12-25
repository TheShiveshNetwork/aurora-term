use std::path::Path;

use aurora_core::AppError;

use crate::command::{exec, exec_ignoring_status, exec_or_empty, require_name, root, with_paths};

/// Content of `path` at `commit`. Empty when the file does not exist there,
/// which is how the diff view renders an added file.
pub fn file_at_commit(cwd: &Path, path: &str, commit: &str) -> Result<String, AppError> {
    let object = format!("{}:{}", require_name(commit)?, path.trim());
    exec_or_empty(cwd, &["show", &object])
}

/// Unstaged changes, as hunks without file headers.
pub fn unstaged_diff(cwd: &Path, path: Option<&str>) -> Result<String, AppError> {
    let raw = match path {
        // `git diff` prints nothing for untracked files, so show the whole file
        // as additions.
        Some(path) => {
            let root = root(cwd)?;
            if is_untracked(&root, path) {
                exec_ignoring_status(&root, &["diff", "--no-index", "--", "/dev/null", path])
            } else {
                exec(&root, &with_paths(&["diff"], &[path]))
            }
        }
        None => exec(cwd, &["diff"]),
    }?;
    Ok(strip_diff_headers(&raw))
}

/// Staged changes, as hunks without file headers.
pub fn staged_diff(cwd: &Path, path: Option<&str>) -> Result<String, AppError> {
    let raw = match path {
        Some(path) => exec(&root(cwd)?, &with_paths(&["diff", "--cached"], &[path])),
        None => exec(cwd, &["diff", "--cached"]),
    }?;
    Ok(strip_diff_headers(&raw))
}

fn is_untracked(cwd: &Path, path: &str) -> bool {
    exec(
        cwd,
        &with_paths(
            &["ls-files", "-z", "--others", "--exclude-standard"],
            &[path],
        ),
    )
    .is_ok_and(|output| output.split('\0').any(|entry| entry == path))
}

fn strip_diff_headers(output: &str) -> String {
    let hunks: Vec<&str> = output
        .lines()
        .skip_while(|line| !line.starts_with("@@"))
        .filter(|line| !line.starts_with("\\ "))
        .collect();
    if hunks.is_empty() {
        output.to_string()
    } else {
        hunks.join("\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn headers_and_newline_markers_are_dropped() {
        let raw = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b";
        assert_eq!(strip_diff_headers(raw), "@@ -1 +1 @@\n-a\n+b");
    }

    #[test]
    fn output_without_hunks_is_kept() {
        let raw = "Binary files a/x and b/x differ";
        assert_eq!(strip_diff_headers(raw), raw);
    }
}
