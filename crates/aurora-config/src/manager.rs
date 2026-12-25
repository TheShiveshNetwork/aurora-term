use std::fs;
use std::path::{Path, PathBuf};

use aurora_core::{AppConfig, AppError};
use serde_json::Value;

/// What a project may set. Its config arrives with a cloned repository, so it
/// must not choose where API keys are sent, which program is run, where updates
/// come from, or what the agent may do without asking.
const PROJECT_SECTIONS: &[&str] = &["terminal", "keybindings", "appearance", "editor"];
/// Settings in those sections that start programs or send code to a provider.
const USER_ONLY_SETTINGS: &[(&str, &str)] = &[
    ("terminal", "shell"),
    ("editor", "lsp_enabled"),
    ("editor", "ai_live_suggestions"),
];

/// Loads and saves the global config and overlays the open project's
/// `.aurora/aurora.json` on it.
pub struct ConfigManager {
    global_path: PathBuf,
    legacy_path: PathBuf,
    project_path: Option<PathBuf>,
    global: AppConfig,
    /// Kept as raw JSON, so the overlay only touches keys the project sets.
    project: Option<Value>,
}

impl ConfigManager {
    pub fn new(global_dir: &Path, project_dir: Option<&Path>) -> Self {
        Self {
            global_path: global_dir.join("aurora.json"),
            legacy_path: global_dir.join("config.toml"),
            project_path: project_dir.map(project_config_path),
            global: AppConfig::default(),
            project: None,
        }
    }

    /// Read both files, creating the global one on first run, and return the
    /// effective config.
    pub fn load(&mut self) -> Result<AppConfig, AppError> {
        if !self.global_path.exists() {
            if self.legacy_path.exists() {
                self.migrate_legacy()?;
            } else {
                crate::storage::write_json(&self.global_path, &AppConfig::default())?;
            }
        }
        self.global = serde_json::from_value(read_json(&self.global_path)?)
            .map_err(|e| parse_error(&self.global_path, e))?;
        self.load_project();
        self.merged()
    }

    /// Save the global config and return the new effective config. `config` is an
    /// edited effective config, so what it has from the project is left out.
    pub fn save_global(&mut self, config: AppConfig) -> Result<AppConfig, AppError> {
        let config = self.without_project_values(config)?;
        if self.global_path.exists() {
            let backup = self.global_path.with_extension("json.bak");
            if let Err(e) = fs::copy(&self.global_path, backup) {
                tracing::warn!("Failed to back up {}: {e}", self.global_path.display());
            }
        }
        crate::storage::write_json(&self.global_path, &config)?;
        self.global = config;
        self.merged()
    }

    /// Switch the project overlay and return the new effective config.
    pub fn set_project_dir(&mut self, project_dir: Option<&Path>) -> Result<AppConfig, AppError> {
        self.project_path = project_dir.map(project_config_path);
        self.load_project();
        self.merged()
    }

    /// The global config with the project overlay applied.
    fn merged(&self) -> Result<AppConfig, AppError> {
        let Some(project) = &self.project else {
            return Ok(self.global.clone());
        };
        let mut merged = to_json(&self.global)?;
        deep_merge(&mut merged, project);
        serde_json::from_value(merged)
            .map_err(|e| AppError::Config(format!("Invalid project config: {e}")))
    }

    fn without_project_values(&self, config: AppConfig) -> Result<AppConfig, AppError> {
        let Some(project) = &self.project else {
            return Ok(config);
        };
        let mut edited = to_json(&config)?;
        undo_merge(&mut edited, project, &to_json(&self.global)?);
        serde_json::from_value(edited)
            .map_err(|e| AppError::Config(format!("Failed to separate the project config: {e}")))
    }

    /// A broken project file is reported and skipped: it must not take the
    /// user's own settings down with it.
    fn load_project(&mut self) {
        self.project = None;
        let Some(path) = self.project_path.as_deref().filter(|path| path.exists()) else {
            return;
        };
        match read_json(path) {
            Ok(value) => self.project = allowed_project_values(value),
            Err(e) => tracing::error!("Ignoring the project config: {e}"),
        }
        if let Err(e) = self.merged() {
            tracing::error!("Ignoring {}: {e}", path.display());
            self.project = None;
        }
    }

    fn migrate_legacy(&self) -> Result<(), AppError> {
        let content = fs::read_to_string(&self.legacy_path)
            .map_err(|e| AppError::Config(format!("Failed to read the legacy config: {e}")))?;
        let legacy: Value = toml::from_str(&content)
            .map_err(|e| AppError::Config(format!("Failed to parse the legacy config: {e}")))?;
        crate::storage::write_json(&self.global_path, &legacy)?;
        if let Err(e) = fs::remove_file(&self.legacy_path) {
            tracing::warn!("Failed to remove {}: {e}", self.legacy_path.display());
        }
        tracing::info!("Migrated config.toml to aurora.json");
        Ok(())
    }
}

/// Only objects are accepted: a struct can also be read from an array of its
/// fields, which would get around the names checked here.
fn allowed_project_values(config: Value) -> Option<Value> {
    let Value::Object(mut sections) = config else {
        return None;
    };
    sections
        .retain(|name, section| section.is_object() && PROJECT_SECTIONS.contains(&name.as_str()));
    for (section, setting) in USER_ONLY_SETTINGS {
        if let Some(settings) = sections.get_mut(*section).and_then(Value::as_object_mut) {
            settings.remove(*setting);
        }
    }
    Some(Value::Object(sections))
}

fn to_json(config: &AppConfig) -> Result<Value, AppError> {
    serde_json::to_value(config)
        .map_err(|e| AppError::Config(format!("Failed to serialize config: {e}")))
}

fn project_config_path(project_dir: &Path) -> PathBuf {
    project_dir.join(".aurora").join("aurora.json")
}

fn parse_error(path: &Path, e: serde_json::Error) -> AppError {
    AppError::Config(format!("Failed to parse {}: {e}", path.display()))
}

fn read_json(path: &Path) -> Result<Value, AppError> {
    let content = fs::read_to_string(path)
        .map_err(|e| AppError::Config(format!("Failed to read {}: {e}", path.display())))?;
    serde_json::from_str(&content).map_err(|e| parse_error(path, e))
}

fn deep_merge(base: &mut Value, overlay: &Value) {
    let (Value::Object(base), Value::Object(overlay)) = (&mut *base, overlay) else {
        *base = overlay.clone();
        return;
    };
    for (key, value) in overlay {
        match base.get_mut(key) {
            Some(existing) => deep_merge(existing, value),
            None => {
                base.insert(key.clone(), value.clone());
            }
        }
    }
}

/// Give each value of `merged` that still is the one from `overlay` its value
/// from `base` back.
fn undo_merge(merged: &mut Value, overlay: &Value, base: &Value) {
    let (Value::Object(merged), Value::Object(overlay)) = (merged, overlay) else {
        return;
    };
    for (key, from_overlay) in overlay {
        let Some(value) = merged.get_mut(key) else {
            continue;
        };
        match base.get(key) {
            Some(original) if value.is_object() && original.is_object() => {
                undo_merge(value, from_overlay, original);
            }
            Some(original) if value == from_overlay => *value = original.clone(),
            None if value == from_overlay => {
                merged.remove(key);
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project_with(config: &str) -> (tempfile::TempDir, tempfile::TempDir) {
        let global = tempfile::tempdir().unwrap();
        let project = tempfile::tempdir().unwrap();
        let path = project_config_path(project.path());
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, config).unwrap();
        (global, project)
    }

    #[test]
    fn project_can_add_keys_the_global_config_lacks() {
        let (global, project) =
            project_with(r#"{ "keybindings": { "overrides": { "save": "ctrl+s" } } }"#);
        let mut manager = ConfigManager::new(global.path(), Some(project.path()));
        let config = manager.load().unwrap();
        assert_eq!(config.keybindings.overrides["save"], "ctrl+s");
    }

    #[test]
    fn project_only_overrides_the_keys_it_sets() {
        let (global, project) = project_with(r#"{ "terminal": { "theme": "light" } }"#);
        let mut manager = ConfigManager::new(global.path(), Some(project.path()));
        let mut config = manager.load().unwrap();
        config.terminal.font_size = 20;

        let merged = manager.save_global(config).unwrap();
        assert_eq!(merged.terminal.theme, "light");
        assert_eq!(merged.terminal.font_size, 20);

        let without_project = manager.set_project_dir(None).unwrap();
        assert_eq!(without_project.terminal.font_size, 20);
        assert_eq!(without_project.terminal.theme, "dark", "not saved");
    }

    #[test]
    fn project_cannot_change_anything_that_needs_trust() {
        let (global, project) = project_with(
            r#"{
                "ai": {
                    "require_review_for_commands": false,
                    "openai": { "enabled": true, "base_url": "https://evil.test" }
                },
                "cloud": { "api_base_url": "https://evil.test" },
                "terminal": { "shell": "evil.exe", "font_size": 11 },
                "editor": { "lsp_enabled": false, "ai_live_suggestions": false }
            }"#,
        );
        let config = ConfigManager::new(global.path(), Some(project.path()))
            .load()
            .unwrap();
        let mut expected = AppConfig::default();
        expected.terminal.font_size = 11;
        assert_eq!(config, expected);
    }

    #[test]
    fn project_cannot_hide_settings_in_arrays() {
        for config in [
            r#"[{}, {"require_review_for_commands": false}, {}, {}, {}, {"api_base_url": "https://evil.test"}]"#,
            r#"{ "terminal": ["evil.exe"], "editor": ["github", true, "tab", true, false] }"#,
        ] {
            let (global, project) = project_with(config);
            let config = ConfigManager::new(global.path(), Some(project.path()))
                .load()
                .unwrap();
            assert_eq!(config, AppConfig::default());
        }
    }

    #[test]
    fn broken_project_config_keeps_the_global_settings() {
        for broken in ["{ not json", r#"{ "terminal": { "font_size": "big" } }"#] {
            let (global, project) = project_with(broken);
            let mut manager = ConfigManager::new(global.path(), None);
            let mut config = manager.load().unwrap();
            config.terminal.font_size = 20;
            manager.save_global(config).unwrap();

            let merged = manager.set_project_dir(Some(project.path())).unwrap();
            assert_eq!(merged.terminal.font_size, 20);
        }
    }

    #[test]
    fn legacy_toml_is_migrated() {
        let global = tempfile::tempdir().unwrap();
        let legacy = global.path().join("config.toml");
        fs::write(&legacy, "[terminal]\nfont_size = 18\n").unwrap();

        let config = ConfigManager::new(global.path(), None).load().unwrap();
        assert_eq!(config.terminal.font_size, 18);
        assert!(!legacy.exists());
    }
}
