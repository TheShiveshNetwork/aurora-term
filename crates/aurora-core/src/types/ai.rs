use serde::Serialize;

/// A model offered by a provider.
#[derive(Debug, Clone, Serialize)]
pub struct ModelInfo {
    pub id: String,
    pub display_name: String,
    pub supports_tools: bool,
    pub max_tokens: Option<u32>,
    pub context_window: Option<u32>,
}
