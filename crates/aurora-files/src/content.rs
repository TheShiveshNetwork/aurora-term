use std::fs;
use std::path::Path;

use aurora_core::AppError;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;

const MAX_TEXT_MEGABYTES: u64 = 10;
const MAX_BINARY_MEGABYTES: u64 = 50;

pub fn read_text(path: &Path) -> Result<String, AppError> {
    require_file(path, MAX_TEXT_MEGABYTES)?;
    Ok(fs::read_to_string(path)?)
}

pub fn read_base64(path: &Path) -> Result<String, AppError> {
    require_file(path, MAX_BINARY_MEGABYTES)?;
    Ok(STANDARD.encode(fs::read(path)?))
}

pub fn write_text(path: &Path, content: &str) -> Result<(), AppError> {
    Ok(fs::write(path, content)?)
}

fn require_file(path: &Path, max_megabytes: u64) -> Result<(), AppError> {
    let metadata = fs::metadata(path)
        .map_err(|e| AppError::Io(format!("Cannot open {}: {e}", path.display())))?;
    if !metadata.is_file() {
        return Err(AppError::Io(format!("Not a file: {}", path.display())));
    }
    if metadata.len() > max_megabytes * 1024 * 1024 {
        return Err(AppError::Io(format!(
            "File is too large (>{max_megabytes}MB)"
        )));
    }
    Ok(())
}
