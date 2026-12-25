//! Configuration schema. Every section fills missing fields from its `Default`,
//! so a config written by an older version, or a hand-written partial one,
//! always loads.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub terminal: TerminalConfig,
    pub ai: AiConfig,
    pub keybindings: KeybindingsConfig,
    pub appearance: AppearanceConfig,
    pub editor: EditorConfig,
    pub cloud: CloudConfig,
    pub updates: UpdatesConfig,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct TerminalConfig {
    pub shell: String,
    pub font_size: u32,
    pub scrollback: u32,
    pub theme: String,
    pub cursor_style: String,
    pub cursor_blink: bool,
    pub restore_tabs: bool,
}

impl Default for TerminalConfig {
    fn default() -> Self {
        let shell = if cfg!(windows) {
            "powershell.exe"
        } else {
            "bash"
        };
        Self {
            shell: shell.to_string(),
            font_size: 14,
            scrollback: 10000,
            theme: "dark".to_string(),
            cursor_style: "block".to_string(),
            cursor_blink: true,
            restore_tabs: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AiConfig {
    pub active_provider: String,
    pub auto_explain: bool,
    pub context_lines: u32,
    pub require_review_for_commands: bool,
    pub require_review_for_writes: bool,
    pub anthropic: ProviderConfig,
    pub openai: ProviderConfig,
    pub gemini: ProviderConfig,
    pub nvidia: ProviderConfig,
    pub ollama: ProviderConfig,
    pub groq: ProviderConfig,
}

impl AiConfig {
    /// Settings of the provider with this id, or `None` for an unknown id.
    pub fn provider(&self, id: &str) -> Option<&ProviderConfig> {
        match id {
            "anthropic" => Some(&self.anthropic),
            "openai" => Some(&self.openai),
            "gemini" => Some(&self.gemini),
            "nvidia" => Some(&self.nvidia),
            "ollama" => Some(&self.ollama),
            "groq" => Some(&self.groq),
            _ => None,
        }
    }
}

impl Default for AiConfig {
    fn default() -> Self {
        let disabled = ProviderConfig {
            enabled: false,
            ..ProviderConfig::default()
        };
        Self {
            active_provider: "groq".to_string(),
            auto_explain: true,
            context_lines: 50,
            require_review_for_commands: true,
            require_review_for_writes: true,
            anthropic: ProviderConfig::default(),
            openai: disabled.clone(),
            gemini: disabled.clone(),
            nvidia: ProviderConfig {
                base_url: Some("https://integrate.api.nvidia.com/v1".to_string()),
                ..disabled.clone()
            },
            ollama: ProviderConfig {
                base_url: Some("http://localhost:11434".to_string()),
                ..disabled
            },
            groq: ProviderConfig {
                base_url: Some("https://api.groq.com/openai/v1".to_string()),
                ..ProviderConfig::default()
            },
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ProviderConfig {
    pub enabled: bool,
    /// Model ids are intentionally not defaulted: they are discovered from the
    /// provider's live model list once credentials exist, or picked manually in
    /// Settings. An empty value means "unset".
    pub fast_model: String,
    pub balanced_model: String,
    pub powerful_model: String,
    /// When set, this model replaces all three tiers.
    pub selected_model: Option<String>,
    pub base_url: Option<String>,
}

impl Default for ProviderConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            fast_model: String::new(),
            balanced_model: String::new(),
            powerful_model: String::new(),
            selected_model: None,
            base_url: None,
        }
    }
}

/// The model to use per tier. Any of them may be empty (unset); callers must
/// surface a "configure a model" error instead of guessing one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelTiers {
    pub fast: String,
    pub balanced: String,
    pub powerful: String,
}

impl ProviderConfig {
    pub fn effective_models(&self) -> ModelTiers {
        let selected = self.selected_model.as_deref().map_or("", str::trim);
        let resolve = |tier: &str| {
            let model = if selected.is_empty() {
                tier.trim()
            } else {
                selected
            };
            model.to_string()
        };
        ModelTiers {
            fast: resolve(&self.fast_model),
            balanced: resolve(&self.balanced_model),
            powerful: resolve(&self.powerful_model),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct KeybindingsConfig {
    pub mode: String,
    pub open_palette: String,
    pub open_ai_bar: String,
    pub new_tab: String,
    pub close_tab: String,
    pub split_h: String,
    pub split_v: String,
    pub overrides: HashMap<String, String>,
}

impl Default for KeybindingsConfig {
    fn default() -> Self {
        Self {
            mode: "vim".to_string(),
            open_palette: "ctrl+p".to_string(),
            open_ai_bar: "ctrl+k".to_string(),
            new_tab: "ctrl+t".to_string(),
            close_tab: "ctrl+w".to_string(),
            split_h: "ctrl+shift+d".to_string(),
            split_v: "ctrl+shift+e".to_string(),
            overrides: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AppearanceConfig {
    pub compact_ui: bool,
    pub show_statusbar: bool,
    pub blur_sidebar: bool,
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            compact_ui: false,
            show_statusbar: true,
            blur_sidebar: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct EditorConfig {
    pub theme: String,
    pub show_minimap: bool,
    pub git_gui_mode: String,
    pub word_wrap: bool,
    pub ai_live_suggestions: bool,
    pub indent_markers: bool,
    pub lsp_enabled: bool,
    pub sticky_scroll: bool,
    pub font_size: u32,
}

impl Default for EditorConfig {
    fn default() -> Self {
        Self {
            theme: "github".to_string(),
            show_minimap: true,
            git_gui_mode: "tab".to_string(),
            word_wrap: true,
            ai_live_suggestions: true,
            indent_markers: true,
            lsp_enabled: true,
            sticky_scroll: false,
            font_size: 14,
        }
    }
}

/// Cloud preferences. `api_base_url` points at the Aurora backend, which serves
/// the update feed and the language-server manifest. An empty URL disables both.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CloudConfig {
    pub auto_sync: bool,
    pub api_base_url: String,
    /// Whether the saved config has been uploaded since its last local change.
    pub synced: bool,
}

impl Default for CloudConfig {
    fn default() -> Self {
        Self {
            auto_sync: false,
            api_base_url: "https://yybxsggbvuzjzlwlwbtv.supabase.co/functions/v1/aurora-api"
                .to_string(),
            synced: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct UpdatesConfig {
    pub enabled: bool,
    pub check_interval_hours: u32,
}

impl Default for UpdatesConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            check_interval_hours: 24,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_sections_and_fields_use_the_documented_defaults() {
        let config: AppConfig =
            serde_json::from_str(r#"{ "editor": { "theme": "nord" }, "updates": {} }"#).unwrap();

        assert_eq!(config.editor.theme, "nord");
        assert_eq!(config.editor.font_size, 14);
        assert!(config.editor.show_minimap);
        assert!(config.updates.enabled);
        assert_eq!(config.cloud, CloudConfig::default());
    }

    #[test]
    fn selected_model_replaces_every_tier() {
        let mut provider = ProviderConfig {
            fast_model: " small ".to_string(),
            ..ProviderConfig::default()
        };
        assert_eq!(provider.effective_models().fast, "small");
        assert_eq!(provider.effective_models().powerful, "");

        provider.selected_model = Some("one".to_string());
        let models = provider.effective_models();
        assert_eq!([models.fast, models.balanced, models.powerful], ["one"; 3]);
    }
}
