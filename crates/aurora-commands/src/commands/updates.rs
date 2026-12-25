use aurora_core::types::update::{UpdateInfo, UpdateStatus};
use aurora_core::AppError;
use tauri::{command, AppHandle, State};

use crate::state::AppState;

#[command]
pub async fn update_check(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<UpdateInfo, AppError> {
    let current = app.package_info().version.to_string();
    let (enabled, api_base_url) = {
        let config = state.config.read().await;
        (config.updates.enabled, config.cloud.api_base_url.clone())
    };
    if !enabled {
        return Ok(UpdateInfo::unavailable(UpdateStatus::Disabled, &current));
    }

    let mut info = aurora_update::check(&api_base_url, &current).await?;
    let ui_state = state.ui_state.lock().await;
    let dismissed = &ui_state.state().dismissed_update_version;
    info.dismissed = dismissed.as_ref() == Some(&info.latest_version);
    Ok(info)
}

#[command]
pub async fn update_dismiss(state: State<'_, AppState>, version: String) -> Result<(), AppError> {
    let mut ui_state = state.ui_state.lock().await;
    ui_state.update(|ui| ui.dismissed_update_version = Some(version))
}

/// Download the installer of the latest version and run it. The address comes
/// from the update feed, never from the frontend.
#[command]
pub async fn update_install(app: AppHandle, state: State<'_, AppState>) -> Result<(), AppError> {
    let info = update_check(app, state).await?;
    if !info.available {
        return Err(AppError::Update("No update available".to_string()));
    }
    let download_url = info
        .download_url
        .ok_or_else(|| AppError::Update("The update has no installer".to_string()))?;
    aurora_update::install(&download_url).await
}
