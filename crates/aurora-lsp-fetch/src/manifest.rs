use std::collections::HashMap;

use aurora_core::AppError;
use serde::{Deserialize, Serialize};

use crate::download::get_json;

/// Overrides the manifest address, for testing locally built bundles.
pub(crate) const MANIFEST_VARIABLE: &str = "AURORA_LSP_BUNDLES_MANIFEST";
const DEFAULT_MANIFEST_URL: &str =
    "https://github.com/TheShiveshNetwork/aurora-term/releases/download/lsp-bundles/manifest.json";

/// Bundles by language id.
pub(crate) type Manifest = HashMap<String, Bundle>;

#[derive(Debug, Deserialize)]
pub(crate) struct Bundle {
    #[serde(flatten)]
    pub entry: BundleEntry,
    /// Archives by platform name.
    pub platforms: HashMap<String, Archive>,
}

/// How to run the server once its archive is extracted.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct BundleEntry {
    pub version: String,
    #[serde(default)]
    pub entry_kind: EntryKind,
    /// The program or script to run, relative to the bundle.
    pub entry_relative: String,
    #[serde(default)]
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum EntryKind {
    /// A script for Node.js.
    Node,
    #[default]
    Native,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Archive {
    pub url: String,
    pub sha256: String,
}

#[derive(Deserialize)]
struct LatestRelease {
    download_url: Option<String>,
    url: Option<String>,
}

pub(crate) async fn fetch(
    http: &reqwest::Client,
    api_base_url: &str,
) -> Result<Manifest, AppError> {
    let url = match std::env::var(MANIFEST_VARIABLE) {
        Ok(url) => url,
        Err(_) => published_url(http, api_base_url).await,
    };
    get_json(http, &url).await
}

/// The backend mirrors the bundles. GitHub is the fallback.
async fn published_url(http: &reqwest::Client, api_base_url: &str) -> String {
    let api_base_url = api_base_url.trim_end_matches('/');
    if api_base_url.is_empty() {
        return DEFAULT_MANIFEST_URL.to_string();
    }
    let release = get_json::<LatestRelease>(http, &format!("{api_base_url}/v1/update/lsp")).await;
    release
        .inspect_err(|e| tracing::warn!("Failed to find the mirrored language servers: {e}"))
        .ok()
        .and_then(|release| release.download_url.or(release.url))
        .unwrap_or_else(|| DEFAULT_MANIFEST_URL.to_string())
}
