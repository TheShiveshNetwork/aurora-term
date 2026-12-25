use aurora_core::types::ai::ModelInfo;
use aurora_core::AppError;
use serde::Deserialize;

use crate::{fetch, secret_header};

/// The largest page size, which fits all models.
const MODELS_URL: &str = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000";

/// Parts of the ids of models that do not chat: images, audio, embeddings,
/// robotics and other special purposes.
const OTHER_PURPOSES: &[&str] = &[
    "-image",
    "imagen",
    "nano-banana",
    "-tts",
    "-live",
    "audio",
    "music",
    "lyria",
    "embedding",
    "grounding",
    "aqa",
    "robotics",
    "bison",
    "cursor",
    "polygem",
];

#[derive(Deserialize)]
struct ModelList {
    #[serde(default)]
    models: Vec<Model>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Model {
    name: String,
    display_name: Option<String>,
    #[serde(default)]
    description: String,
    #[serde(default)]
    supported_generation_methods: Vec<String>,
    input_token_limit: Option<u32>,
    output_token_limit: Option<u32>,
}

pub(crate) async fn list_models(
    http: &reqwest::Client,
    api_key: &str,
) -> Result<Vec<ModelInfo>, AppError> {
    let request = http
        .get(MODELS_URL)
        .header("x-goog-api-key", secret_header(api_key)?);
    let list: ModelList = fetch(request).await?;
    Ok(list
        .models
        .into_iter()
        .filter(is_chat_model)
        .map(to_model_info)
        .collect())
}

fn is_chat_model(model: &Model) -> bool {
    let name = model.name.to_lowercase();
    let description = model.description.to_lowercase();
    let retired = description.contains("deprecated") || description.contains("shut down");
    let generates = model
        .supported_generation_methods
        .iter()
        .any(|method| method == "generateContent");
    generates && !retired && !OTHER_PURPOSES.iter().any(|part| name.contains(part))
}

fn to_model_info(model: Model) -> ModelInfo {
    let id = model
        .name
        .strip_prefix("models/")
        .unwrap_or(&model.name)
        .to_string();
    ModelInfo {
        display_name: model.display_name.unwrap_or_else(|| id.clone()),
        id,
        supports_tools: true,
        max_tokens: model.output_token_limit,
        context_window: model.input_token_limit,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_current_chat_models_are_offered() {
        let list: ModelList = serde_json::from_str(
            r#"{ "models": [
                { "name": "models/chat", "displayName": "Chat", "inputTokenLimit": 5,
                  "supportedGenerationMethods": ["generateContent"] },
                { "name": "models/chat-tts", "supportedGenerationMethods": ["generateContent"] },
                { "name": "models/old", "description": "Deprecated.",
                  "supportedGenerationMethods": ["generateContent"] },
                { "name": "models/other", "supportedGenerationMethods": ["countTokens"] }
            ] }"#,
        )
        .unwrap();
        let models: Vec<ModelInfo> = list
            .models
            .into_iter()
            .filter(is_chat_model)
            .map(to_model_info)
            .collect();
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, "chat");
        assert_eq!(models[0].display_name, "Chat");
        assert_eq!(models[0].context_window, Some(5));
    }
}
