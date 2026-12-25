use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use aurora_core::lsp::ServerCommand;
use aurora_core::AppError;

use crate::archive::{is_contained, make_executable};
use crate::download::{http_client, install};
use crate::manifest::{self, BundleEntry, EntryKind};
use crate::{node_runtime, platform};

/// Servers that come with a toolchain the user has to install, with their
/// arguments.
const HOST_SERVERS: &[(&str, &str, &[&str])] = &[
    ("swift", "sourcekit-lsp", &[]),
    ("scala", "metals", &[]),
    ("ruby", "ruby-lsp", &[]),
    ("r", "R", &["--slave", "-e", "languageserver::run()"]),
];
const JVM_LANGUAGES: &[&str] = &["java", "kotlin", "scala", "clojure"];
const JVM_MEMORY_LIMIT: &str = "-Xmx512m";

/// Describes an installed bundle. Written last, so it marks a complete one.
const INSTALLED_FILE: &str = ".installed.json";

pub struct LspInstaller {
    http: reqwest::Client,
    cache_dir: PathBuf,
    api_base_url: String,
    /// One lock per language, so that different ones install in parallel.
    installing: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    installing_node: tokio::sync::Mutex<()>,
}

impl LspInstaller {
    pub fn new(cache_dir: PathBuf, api_base_url: String) -> Result<Self, AppError> {
        Ok(Self {
            http: http_client()?,
            cache_dir,
            api_base_url,
            installing: Mutex::default(),
            installing_node: tokio::sync::Mutex::new(()),
        })
    }

    /// The command that runs the server of `language_id`, installing the server
    /// first if necessary.
    pub async fn ensure_installed(&self, language_id: &str) -> Result<ServerCommand, AppError> {
        let is_language_id = !language_id.is_empty()
            && language_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'));
        if !is_language_id {
            return Err(AppError::Lsp(format!("Invalid language: {language_id}")));
        }
        let environment = if JVM_LANGUAGES.contains(&language_id) {
            vec![(
                "JAVA_TOOL_OPTIONS".to_string(),
                JVM_MEMORY_LIMIT.to_string(),
            )]
        } else {
            Vec::new()
        };

        let host_server = HOST_SERVERS
            .iter()
            .find(|(language, _, _)| *language == language_id);
        if let Some((_, program, args)) = host_server {
            let program = which::which(program).map_err(|_| {
                AppError::Lsp(format!(
                    "{program} is not installed (required for {language_id})"
                ))
            })?;
            return Ok(ServerCommand {
                program,
                args: args.iter().map(|arg| arg.to_string()).collect(),
                environment,
            });
        }

        let lock = self.language_lock(language_id);
        let _installing = lock.lock().await;
        let folder = self.cache_dir.join(language_id);
        let (entry, path) = match installed(&folder).await {
            Some(installed) => installed,
            None => self.install(language_id, &folder).await?,
        };

        let (program, mut args) = match entry.entry_kind {
            EntryKind::Native => (path, Vec::new()),
            EntryKind::Node => {
                let _installing_node = self.installing_node.lock().await;
                let node = node_runtime::ensure(&self.http, &self.cache_dir).await?;
                (node, vec![path.to_string_lossy().into_owned()])
            }
        };
        args.extend(entry.args);
        Ok(ServerCommand {
            program,
            args,
            environment,
        })
    }

    async fn install(
        &self,
        language_id: &str,
        folder: &Path,
    ) -> Result<(BundleEntry, PathBuf), AppError> {
        let platform = platform::current()?;
        let mut manifest = manifest::fetch(&self.http, &self.api_base_url).await?;
        let bundle = manifest.remove(language_id).ok_or_else(|| {
            AppError::Lsp(format!("There is no language server for {language_id}"))
        })?;
        let archive = bundle.platforms.get(platform).ok_or_else(|| {
            AppError::Lsp(format!(
                "The {language_id} language server is not available for {platform}"
            ))
        })?;

        tracing::info!(
            "Installing the {language_id} language server {}",
            bundle.entry.version
        );
        install(&self.http, archive, folder).await?;
        let path = entry_path(folder, &bundle.entry).ok_or_else(|| {
            AppError::Lsp(format!(
                "The {language_id} bundle does not contain {}",
                bundle.entry.entry_relative
            ))
        })?;
        make_executable(&path)?;
        let description = serde_json::to_string(&bundle.entry)
            .map_err(|e| AppError::Lsp(format!("Failed to describe the bundle: {e}")))?;
        tokio::fs::write(folder.join(INSTALLED_FILE), description).await?;
        Ok((bundle.entry, path))
    }

    fn language_lock(&self, language_id: &str) -> Arc<tokio::sync::Mutex<()>> {
        self.installing
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(language_id.to_string())
            .or_default()
            .clone()
    }
}

async fn installed(folder: &Path) -> Option<(BundleEntry, PathBuf)> {
    let description = tokio::fs::read(folder.join(INSTALLED_FILE)).await.ok()?;
    let entry: BundleEntry = serde_json::from_slice(&description).ok()?;
    let path = entry_path(folder, &entry)?;
    Some((entry, path))
}

/// The file to run. The manifest names it the same on all platforms, while on
/// Windows a native server is an `.exe` or a script.
fn entry_path(folder: &Path, entry: &BundleEntry) -> Option<PathBuf> {
    let relative = Path::new(&entry.entry_relative);
    if !is_contained(relative) {
        return None;
    }
    let path = folder.join(relative);
    let mut candidates = Vec::new();
    if cfg!(windows) && entry.entry_kind == EntryKind::Native {
        candidates.extend(["exe", "bat", "cmd"].map(|extension| path.with_extension(extension)));
    }
    candidates.push(path);
    candidates.into_iter().find(|path| path.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(entry_kind: EntryKind, entry_relative: &str) -> BundleEntry {
        BundleEntry {
            version: "1".to_string(),
            entry_kind,
            entry_relative: entry_relative.to_string(),
            args: vec!["lsp".to_string()],
        }
    }

    #[tokio::test]
    async fn an_installed_server_is_used_without_any_request() {
        let cache = tempfile::tempdir().unwrap();
        let folder = cache.path().join("toml");
        std::fs::create_dir_all(&folder).unwrap();
        let program = folder.join(format!("taplo{}", std::env::consts::EXE_SUFFIX));
        std::fs::write(&program, "").unwrap();
        let description = serde_json::to_string(&entry(EntryKind::Native, "taplo")).unwrap();
        std::fs::write(folder.join(INSTALLED_FILE), description).unwrap();

        // Any request would fail, as only https is allowed.
        let installer =
            LspInstaller::new(cache.path().to_path_buf(), "http://localhost".to_string()).unwrap();
        let command = installer.ensure_installed("toml").await.unwrap();
        assert_eq!(command.program, program);
        assert_eq!(command.args, ["lsp"]);
        assert!(installer.ensure_installed("../toml").await.is_err());
    }

    #[test]
    fn entries_outside_the_bundle_are_ignored() {
        let cache = tempfile::tempdir().unwrap();
        let folder = cache.path().join("toml");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(cache.path().join("outside"), "").unwrap();
        assert!(entry_path(&folder, &entry(EntryKind::Node, "../outside")).is_none());
    }

    #[test]
    fn manifest_entries_parse() {
        let json = r#"{"css": {"version": "4", "entry_kind": "node", "entry_relative": "a.js",
            "args": ["--stdio"], "platforms": {"win-x64": {"url": "https://x", "sha256": "0"}}}}"#;
        let manifest: manifest::Manifest = serde_json::from_str(json).unwrap();
        assert_eq!(manifest["css"].entry.entry_kind, EntryKind::Node);
        assert_eq!(manifest["css"].platforms["win-x64"].sha256, "0");
    }
}
