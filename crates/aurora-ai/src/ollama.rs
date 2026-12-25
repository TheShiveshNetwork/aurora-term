use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use serde::Deserialize;

use crate::fetch;

#[derive(Deserialize)]
struct ModelList {
    models: Vec<Model>,
}

#[derive(Deserialize)]
struct Model {
    name: String,
    #[serde(default)]
    details: Details,
}

#[derive(Default, Deserialize)]
struct Details {
    #[serde(default)]
    parameter_size: String,
}

pub(crate) async fn list_models(
    http: &reqwest::Client,
    base_url: &str,
) -> Result<Vec<ModelInfo>, AppError> {
    let list: ModelList = fetch(http.get(format!("{base_url}/api/tags"))).await?;
    if list.models.is_empty() {
        return Err(AppError::Ai(
            "Ollama has no models yet. Pull one first.".to_string(),
        ));
    }
    Ok(list.models.into_iter().map(to_model_info).collect())
}

fn to_model_info(model: Model) -> ModelInfo {
    let size = model.details.parameter_size;
    ModelInfo {
        display_name: if size.is_empty() {
            model.name.clone()
        } else {
            format!("{} ({size})", model.name)
        },
        id: model.name,
        supports_tools: true,
        max_tokens: None,
        context_window: None,
    }
}
