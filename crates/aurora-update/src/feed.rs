use aurora_core::types::update::{UpdateInfo, UpdateStatus};
use aurora_core::AppError;
use reqwest::StatusCode;
use semver::Version;
use serde::Deserialize;

use crate::http_client;

/// The newest release, as served by `site/supabase/functions/aurora-api`.
#[derive(Debug, Deserialize)]
struct Release {
    version: String,
    url: Option<String>,
    download_url: Option<String>,
    notes: Option<String>,
    published_at: Option<String>,
}

/// Compare `current_version` with the newest release. An empty `api_base_url`
/// disables updates.
pub async fn check(api_base_url: &str, current_version: &str) -> Result<UpdateInfo, AppError> {
    let api_base_url = api_base_url.trim_end_matches('/');
    if api_base_url.is_empty() {
        return Ok(UpdateInfo::unavailable(
            UpdateStatus::Disabled,
            current_version,
        ));
    }
    let response = http_client()?
        .get(format!("{api_base_url}/v1/update/latest"))
        .send()
        .await
        .map_err(|e| AppError::Update(format!("Failed to check for updates: {e}")))?;
    if response.status() == StatusCode::NOT_FOUND {
        return Ok(UpdateInfo::unavailable(
            UpdateStatus::UpToDate,
            current_version,
        ));
    }
    let release: Release = response
        .error_for_status()
        .map_err(|e| AppError::Update(format!("Failed to check for updates: {e}")))?
        .json()
        .await
        .map_err(|e| AppError::Update(format!("Failed to read the release: {e}")))?;
    to_update_info(release, current_version)
}

fn to_update_info(release: Release, current_version: &str) -> Result<UpdateInfo, AppError> {
    let current = parse_version(current_version)?;
    let latest = parse_version(&release.version)?;
    // A stable build is never offered a prerelease.
    let suitable = latest.pre.is_empty() || !current.pre.is_empty();
    if !suitable || latest <= current {
        return Ok(UpdateInfo::unavailable(
            UpdateStatus::UpToDate,
            current_version,
        ));
    }
    Ok(UpdateInfo {
        status: UpdateStatus::Available,
        available: true,
        current_version: current_version.to_string(),
        latest_version: release.version,
        url: release.url,
        download_url: release.download_url,
        notes: release.notes,
        published_at: release.published_at,
        dismissed: false,
    })
}

fn parse_version(version: &str) -> Result<Version, AppError> {
    Version::parse(version.trim_start_matches('v'))
        .map_err(|e| AppError::Update(format!("Invalid version {version}: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn is_offered(latest: &str, current: &str) -> bool {
        let release = serde_json::json!({ "version": latest });
        let release = serde_json::from_value(release).unwrap();
        to_update_info(release, current).unwrap().available
    }

    #[test]
    fn only_newer_suitable_releases_are_offered() {
        assert!(is_offered("0.2.0", "0.1.0"));
        assert!(is_offered("v0.2.0", "0.1.0"));
        assert!(!is_offered("0.1.0", "0.1.0"));
        assert!(!is_offered("0.1.0", "0.2.0"));
        assert!(!is_offered("0.2.0-beta.1", "0.1.0"));
        assert!(is_offered("0.2.0-beta.2", "0.2.0-beta.1"));
        assert!(is_offered("0.2.0", "0.2.0-beta.1"));
    }
}
