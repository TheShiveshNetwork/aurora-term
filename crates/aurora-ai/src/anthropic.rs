use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use serde::Deserialize;

use crate::{fetch, secret_header};

const MODELS_URL: &str = "https://api.anthropic.com/v1/models?limit=100";

#[derive(Deserialize)]
struct ModelList {
    data: Vec<Model>,
}

#[derive(Deserialize)]
struct Model {
    id: String,
    display_name: Option<String>,
    max_tokens: Option<u32>,
    max_input_tokens: Option<u32>,
    capabilities: Option<Capabilities>,
}

#[derive(Deserialize)]
struct Capabilities {
    structured_outputs: Option<Capability>,
}

#[derive(Deserialize)]
struct Capability {
    supported: bool,
}

pub(crate) async fn list_models(
    http: &reqwest::Client,
    api_key: &str,
) -> Result<Vec<ModelInfo>, AppError> {
    let request = http
        .get(MODELS_URL)
        .header("x-api-key", secret_header(api_key)?)
        .header("anthropic-version", "2023-06-01");
    let list: ModelList = fetch(request).await?;
    Ok(list.data.into_iter().map(to_model_info).collect())
}

fn to_model_info(model: Model) -> ModelInfo {
    let supports_tools = model
        .capabilities
        .and_then(|capabilities| capabilities.structured_outputs)
        .is_some_and(|capability| capability.supported);
    ModelInfo {
        display_name: model.display_name.unwrap_or_else(|| model.id.clone()),
        id: model.id,
        supports_tools,
        max_tokens: model.max_tokens,
        context_window: model.max_input_tokens,
    }
}
