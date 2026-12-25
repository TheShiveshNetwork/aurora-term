use aurora_core::{AppConfig, AppError};
use tauri::{command, AppHandle, Emitter, State};

use crate::state::AppState;

#[command]
pub async fn config_get(state: State<'_, AppState>) -> Result<AppConfig, AppError> {
    Ok(state.config.read().await.clone())
}

/// Save the user's config and tell all windows about the new effective one.
#[command]
pub async fn config_save_global(
    app: AppHandle,
    state: State<'_, AppState>,
    config: AppConfig,
) -> Result<(), AppError> {
    let mut manager = state.config_manager.lock().await;
    let merged = manager.save_global(config)?;
    *state.config.write().await = merged.clone();
    let _ = app.emit("config_changed", merged);
    Ok(())
}
