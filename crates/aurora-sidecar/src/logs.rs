use std::fs;
use std::path::{Path, PathBuf};

use aurora_core::AppError;
use chrono::{Days, Local, NaiveDate};

const RETENTION: Days = Days::new(7);

/// Create `directory`, delete expired agent logs in it and return the path of
/// today's log file.
pub fn prepare_log_file(directory: &Path) -> Result<PathBuf, AppError> {
    fs::create_dir_all(directory)?;
    let today = Local::now().date_naive();
    for entry in fs::read_dir(directory)?.flatten() {
        let expired = log_date(&entry.file_name().to_string_lossy())
            .is_some_and(|date| date + RETENTION < today);
        if expired {
            if let Err(e) = fs::remove_file(entry.path()) {
                tracing::warn!("Failed to delete {}: {e}", entry.path().display());
            }
        }
    }
    Ok(directory.join(format!("aurora-agent.{today}.log")))
}

fn log_date(file_name: &str) -> Option<NaiveDate> {
    file_name
        .strip_prefix("aurora-agent.")?
        .strip_suffix(".log")?
        .parse()
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_expired_agent_logs_are_deleted() {
        let directory = tempfile::tempdir().unwrap();
        let recent = format!(
            "aurora-agent.{}.log",
            Local::now().date_naive() - Days::new(2)
        );
        for name in [
            "aurora-agent.2020-01-01.log",
            "other.2020-01-01.log",
            &recent,
        ] {
            fs::write(directory.path().join(name), "").unwrap();
        }

        prepare_log_file(directory.path()).unwrap();
        assert!(!directory
            .path()
            .join("aurora-agent.2020-01-01.log")
            .exists());
        assert!(directory.path().join("other.2020-01-01.log").exists());
        assert!(directory.path().join(recent).exists());
    }
}
