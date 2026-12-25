use std::fs;
use std::path::Path;

use aurora_core::AppError;
use serde::Serialize;

/// Write `value` as JSON through a temporary file, so a crash mid-write leaves
/// the previous version intact.
pub(crate) fn write_json(path: &Path, value: &impl Serialize) -> Result<(), AppError> {
    let error = |action: &str, e: &dyn std::fmt::Display| {
        AppError::Config(format!("Failed to {action} {}: {e}", path.display()))
    };

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| error("create the folder of", &e))?;
    }
    let content = serde_json::to_string_pretty(value).map_err(|e| error("serialize", &e))?;
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, content).map_err(|e| error("write", &e))?;
    fs::rename(&temporary, path).map_err(|e| error("replace", &e))
}
