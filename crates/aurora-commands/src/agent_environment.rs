use aurora_config::keychain;
use aurora_core::AppConfig;

struct ProviderVariables {
    id: &'static str,
    api_key: &'static [&'static str],
    base_url: Option<&'static str>,
}

const PROVIDERS: &[ProviderVariables] = &[
    ProviderVariables {
        id: "anthropic",
        api_key: &["ANTHROPIC_API_KEY"],
        base_url: Some("ANTHROPIC_BASE_URL"),
    },
    ProviderVariables {
        id: "gemini",
        api_key: &["GOOGLE_GENERATIVE_AI_API_KEY"],
        base_url: Some("GEMINI_BASE_URL"),
    },
    ProviderVariables {
        id: "groq",
        api_key: &["GROQ_API_KEY"],
        base_url: None,
    },
    ProviderVariables {
        id: "kimi",
        api_key: &["KIMI_API_KEY"],
        base_url: None,
    },
    ProviderVariables {
        id: "nvidia",
        api_key: &["NVIDIA_API_KEY"],
        base_url: Some("NVIDIA_BASE_URL"),
    },
    ProviderVariables {
        id: "ollama",
        api_key: &[],
        base_url: Some("OLLAMA_BASE_URL"),
    },
    ProviderVariables {
        id: "openai",
        api_key: &["OPENAI_API_KEY"],
        base_url: Some("OPENAI_BASE_URL"),
    },
];

const FALLBACK_PROVIDER: &str = "groq";

/// The AI settings as the variables that the agent reads, both when it starts
/// and when it receives changed settings. Contains API keys. Blocks on the
/// keychain.
pub fn agent_environment(config: &AppConfig) -> Vec<(String, String)> {
    let mut environment = Vec::new();
    let mut set = |name: &str, value: String| environment.push((name.to_string(), value));

    for provider in PROVIDERS {
        if !provider.api_key.is_empty() {
            // One unreadable key must not take the other providers down.
            match keychain::get_api_key(provider.id) {
                Ok(Some(key)) => provider
                    .api_key
                    .iter()
                    .for_each(|name| set(name, key.clone())),
                Ok(None) => {}
                Err(e) => tracing::warn!("No API key for {}: {e}", provider.id),
            }
        }
        let base_url = config
            .ai
            .provider(provider.id)
            .and_then(|settings| settings.base_url.clone());
        if let (Some(name), Some(base_url)) = (provider.base_url, base_url) {
            set(name, base_url);
        }
    }

    let active = config.ai.active_provider.to_lowercase();
    let models = config
        .ai
        .provider(&active)
        .or_else(|| config.ai.provider(FALLBACK_PROVIDER))
        .map(|settings| settings.effective_models());
    set("ACTIVE_AI_PROVIDER", active);
    if let Some(models) = models {
        set("ACTIVE_AI_MODEL_FAST", models.fast);
        set("ACTIVE_AI_MODEL_BALANCED", models.balanced);
        set("ACTIVE_AI_MODEL_POWERFUL", models.powerful);
    }
    environment
}
