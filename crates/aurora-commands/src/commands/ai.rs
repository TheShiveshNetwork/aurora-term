use std::collections::HashMap;

use aurora_config::keychain;
use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use tauri::{command, State};

use crate::blocking::run_blocking;
use crate::state::AppState;

const PROVIDERS_WITH_KEYS: &[&str] = &["anthropic", "openai", "gemini", "nvidia", "groq"];
const LOCAL_PROVIDER: &str = "ollama";

#[command]
pub async fn ai_save_api_key(provider: String, key: String) -> Result<(), AppError> {
    let key = key.trim().to_string();
    if key.is_empty() {
        return Err(AppError::Config("The API key is empty".to_string()));
    }
    require_provider(&provider)?;
    run_blocking(move || keychain::save_api_key(&provider, &key)).await
}

#[command]
pub async fn ai_delete_api_key(provider: String) -> Result<(), AppError> {
    require_provider(&provider)?;
    run_blocking(move || keychain::delete_api_key(&provider)).await
}

/// Which providers are ready to use, by id. The keys themselves never leave the
/// backend.
#[command]
pub async fn ai_provider_status() -> Result<HashMap<&'static str, bool>, AppError> {
    run_blocking(|| {
        let mut status = HashMap::from([(LOCAL_PROVIDER, true)]);
        for provider in PROVIDERS_WITH_KEYS {
            // One key that cannot be read must not hide the others.
            let key = keychain::get_api_key(provider).unwrap_or_else(|e| {
                tracing::warn!("Cannot read the API key of {provider}: {e}");
                None
            });
            status.insert(provider, key.is_some());
        }
        Ok(status)
    })
    .await
}

#[command]
pub async fn ai_fetch_models(
    state: State<'_, AppState>,
    provider: String,
) -> Result<Vec<ModelInfo>, AppError> {
    let settings = state
        .config
        .read()
        .await
        .ai
        .provider(&provider)
        .cloned()
        .ok_or_else(|| unknown_provider(&provider))?;
    let key = if provider == LOCAL_PROVIDER {
        None
    } else {
        let provider = provider.clone();
        run_blocking(move || keychain::get_api_key(&provider)).await?
    };
    aurora_ai::list_models(&provider, &settings, key.as_deref()).await
}

fn require_provider(provider: &str) -> Result<(), AppError> {
    if PROVIDERS_WITH_KEYS.contains(&provider) {
        Ok(())
    } else {
        Err(unknown_provider(provider))
    }
}

fn unknown_provider(provider: &str) -> AppError {
    AppError::Ai(format!("Unknown provider: {provider}"))
}
