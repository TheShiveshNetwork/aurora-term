//! Lists the models that AI providers offer. Conversations run in the agent
//! sidecar.

mod anthropic;
mod gemini;
mod ollama;
mod openai;

use std::time::Duration;

use aurora_core::config::ProviderConfig;
use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use reqwest::header::HeaderValue;
use reqwest::RequestBuilder;
use serde::de::DeserializeOwned;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

const OPENAI_BASE_URL: &str = "https://api.openai.com/v1";
const GROQ_BASE_URL: &str = "https://api.groq.com/openai/v1";
const NVIDIA_BASE_URL: &str = "https://integrate.api.nvidia.com/v1";
const OLLAMA_BASE_URL: &str = "http://localhost:11434";

/// List the models of the provider with this id. `api_key` is not needed for
/// Ollama.
pub async fn list_models(
    provider_id: &str,
    provider: &ProviderConfig,
    api_key: Option<&str>,
) -> Result<Vec<ModelInfo>, AppError> {
    let http = reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|e| AppError::Ai(format!("Failed to create the HTTP client: {e}")))?;
    let base_url = |default: &'static str| {
        provider
            .base_url
            .as_deref()
            .map(|url| url.trim().trim_end_matches('/'))
            .filter(|url| !url.is_empty())
            .unwrap_or(default)
    };
    if provider_id == "ollama" {
        return ollama::list_models(&http, base_url(OLLAMA_BASE_URL)).await;
    }

    let api_key =
        api_key.ok_or_else(|| AppError::Ai(format!("No API key is saved for {provider_id}")))?;
    match provider_id {
        "anthropic" => anthropic::list_models(&http, api_key).await,
        "gemini" => gemini::list_models(&http, api_key).await,
        "openai" => {
            let tool_models = openai::OPENAI_TOOL_MODELS;
            openai::list_models(&http, base_url(OPENAI_BASE_URL), api_key, tool_models).await
        }
        "groq" => {
            let tool_models = openai::OPENAI_TOOL_MODELS;
            openai::list_models(&http, base_url(GROQ_BASE_URL), api_key, tool_models).await
        }
        "nvidia" => {
            let tool_models = openai::NVIDIA_TOOL_MODELS;
            openai::list_models(&http, base_url(NVIDIA_BASE_URL), api_key, tool_models).await
        }
        _ => Err(AppError::Ai(format!("Unknown provider: {provider_id}"))),
    }
}

async fn fetch<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, AppError> {
    request
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| AppError::Ai(format!("Failed to list the models: {e}")))?
        .json()
        .await
        .map_err(|e| AppError::Ai(format!("Failed to read the model list: {e}")))
}

/// A header value that is left out of debug output.
fn secret_header(api_key: &str) -> Result<HeaderValue, AppError> {
    let mut value = HeaderValue::from_str(api_key)
        .map_err(|_| AppError::Ai("The API key has invalid characters".to_string()))?;
    value.set_sensitive(true);
    Ok(value)
}
