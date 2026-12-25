use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use aurora_core::AppError;
use aurora_system::MemoryUsage;
use tauri::command;

use crate::blocking::run_blocking;

const COMMANDS_MAX_AGE: Duration = Duration::from_secs(10 * 60);

/// The PATH scan reads thousands of directory entries and every terminal asks
/// for it.
static COMMANDS: Mutex<Option<(Instant, Arc<Vec<String>>)>> = Mutex::new(None);

#[command]
pub async fn get_system_info() -> Result<MemoryUsage, AppError> {
    run_blocking(|| Ok(aurora_system::memory_usage())).await
}

#[command]
pub async fn read_shell_history() -> Result<Vec<String>, AppError> {
    run_blocking(|| Ok(aurora_system::shell_history())).await
}

#[command]
pub async fn get_available_commands() -> Result<Arc<Vec<String>>, AppError> {
    run_blocking(|| {
        let mut cached = COMMANDS.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((scanned, commands)) = &*cached {
            if scanned.elapsed() < COMMANDS_MAX_AGE {
                return Ok(commands.clone());
            }
        }
        let commands = Arc::new(aurora_system::available_commands());
        *cached = Some((Instant::now(), commands.clone()));
        Ok(commands)
    })
    .await
}
