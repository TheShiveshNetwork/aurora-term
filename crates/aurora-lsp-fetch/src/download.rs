use std::path::Path;
use std::time::Duration;

use aurora_core::AppError;
use serde::de::DeserializeOwned;
use sha2::{Digest, Sha256};
use tokio::fs;
use tokio::io::AsyncWriteExt;

use crate::archive;
use crate::manifest::{Archive, MANIFEST_VARIABLE};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Limits the time without any progress, as large bundles may take minutes.
const READ_TIMEOUT: Duration = Duration::from_secs(30);

pub(crate) fn http_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .user_agent("aurora-term")
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .https_only(std::env::var_os(MANIFEST_VARIABLE).is_none())
        .build()
        .map_err(|e| AppError::Lsp(format!("Failed to create the HTTP client: {e}")))
}

pub(crate) async fn get_json<T: DeserializeOwned>(
    http: &reqwest::Client,
    url: &str,
) -> Result<T, AppError> {
    let response = get(http, url).await?;
    response.json().await.map_err(|e| request_error(url, &e))
}

/// Replace the contents of `target` with those of `archive`. The caller marks
/// the folder as installed afterwards, because a crash can leave it incomplete.
pub(crate) async fn install(
    http: &reqwest::Client,
    source: &Archive,
    target: &Path,
) -> Result<(), AppError> {
    if fs::try_exists(target).await? {
        fs::remove_dir_all(target).await?;
    }
    fs::create_dir_all(target).await?;

    let file = target.with_extension("download");
    let result = async {
        download(http, source, &file).await?;
        archive::extract(&source.url, &file, target).await
    }
    .await;
    if let Err(e) = fs::remove_file(&file).await {
        tracing::warn!("Failed to delete {}: {e}", file.display());
    }
    result
}

async fn download(http: &reqwest::Client, source: &Archive, file: &Path) -> Result<(), AppError> {
    let mut response = get(http, &source.url).await?;
    let mut output = fs::File::create(file).await?;
    let mut hasher = Sha256::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| request_error(&source.url, &e))?
    {
        hasher.update(&chunk);
        output.write_all(&chunk).await?;
    }
    output.flush().await?;

    let checksum = hex::encode(hasher.finalize());
    if checksum.eq_ignore_ascii_case(&source.sha256) {
        Ok(())
    } else {
        Err(AppError::Lsp(format!(
            "Checksum mismatch for {}: expected {}, got {checksum}",
            source.url, source.sha256
        )))
    }
}

async fn get(http: &reqwest::Client, url: &str) -> Result<reqwest::Response, AppError> {
    http.get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| request_error(url, &e))
}

fn request_error(url: &str, error: &reqwest::Error) -> AppError {
    AppError::Lsp(if error.is_connect() || error.is_timeout() {
        format!("Network Error: {url} is unreachable: {error}")
    } else {
        format!("Request to {url} failed: {error}")
    })
}
