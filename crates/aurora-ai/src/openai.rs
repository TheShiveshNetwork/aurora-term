//! The model list of OpenAI and of providers with a compatible API.

use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use serde::Deserialize;

use crate::fetch;

/// Prefixes of models known to call tools. The API does not report it.
pub(crate) const OPENAI_TOOL_MODELS: &[&str] = &["gpt-5", "gpt-4", "o1", "o3", "o4"];
pub(crate) const NVIDIA_TOOL_MODELS: &[&str] = &[
    "meta/llama-3.1",
    "meta/llama-3.2",
    "meta/llama-3.3",
    "meta/llama-4",
    "nvidia/nemotron-4",
    "nvidia/llama",
    "deepseek/deepseek",
    "deepseek-ai/DeepSeek",
    "qwen/qwen2",
    "qwen/qwen3",
    "mistralai/mistral",
    "mistralai/mixtral",
    "mistralai/Mistral",
    "ibm/granite",
];

#[derive(Deserialize)]
struct ModelList {
    data: Vec<Model>,
}

#[derive(Deserialize)]
struct Model {
    id: String,
    /// Groq keeps retired models in the list and marks them inactive.
    active: Option<bool>,
}

pub(crate) async fn list_models(
    http: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    tool_models: &[&str],
) -> Result<Vec<ModelInfo>, AppError> {
    let request = http.get(format!("{base_url}/models")).bearer_auth(api_key);
    let list: ModelList = fetch(request).await?;
    Ok(list
        .data
        .into_iter()
        .filter(|model| model.active != Some(false))
        .map(|model| ModelInfo {
            supports_tools: tool_models
                .iter()
                .any(|prefix| model.id.starts_with(prefix)),
            display_name: model.id.clone(),
            id: model.id,
            max_tokens: None,
            context_window: None,
        })
        .collect())
}
