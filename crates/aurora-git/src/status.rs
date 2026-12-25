use std::path::Path;

use aurora_core::AppError;
use serde::Serialize;

use crate::command::exec;

#[derive(Debug, PartialEq, Serialize)]
pub struct StatusEntry {
    pub path: String,
    /// Staging area status.
    pub x: String,
    /// Working tree status.
    pub y: String,
}

pub fn status(cwd: &Path) -> Result<Vec<StatusEntry>, AppError> {
    let output = exec(
        cwd,
        &["status", "--porcelain", "-z", "--untracked-files=all"],
    )?;
    Ok(parse_status(&output))
}

/// `-z` is what keeps paths verbatim: the default format quotes and escapes
/// names with spaces or non-ASCII characters, and those no longer name a file.
fn parse_status(output: &str) -> Vec<StatusEntry> {
    let mut entries = Vec::new();
    let mut records = output.split('\0');
    while let Some(record) = records.next() {
        let (Some(x), Some(y), Some(path)) = (record.get(..1), record.get(1..2), record.get(3..))
        else {
            continue;
        };
        // A rename or copy carries its original path in the next record.
        if matches!(x, "R" | "C") || matches!(y, "R" | "C") {
            records.next();
        }
        entries.push(StatusEntry {
            path: path.to_string(),
            x: x.to_string(),
            y: y.to_string(),
        });
    }
    entries
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(x: &str, y: &str, path: &str) -> StatusEntry {
        StatusEntry {
            path: path.into(),
            x: x.into(),
            y: y.into(),
        }
    }

    #[test]
    fn rename_consumes_its_original_path() {
        let entries = parse_status("R  new name.rs\0old.rs\0 M späce.rs\0?? a\0");
        assert_eq!(
            entries,
            [
                entry("R", " ", "new name.rs"),
                entry(" ", "M", "späce.rs"),
                entry("?", "?", "a"),
            ]
        );
    }
}
