use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateStatus {
    Available,
    UpToDate,
    Disabled,
}

/// Result of an update check. `available` is a convenience flag derived from
/// `status`; `dismissed` tells the UI not to nag about this version again.
#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub status: UpdateStatus,
    pub available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub url: Option<String>,
    pub download_url: Option<String>,
    pub notes: Option<String>,
    pub published_at: Option<String>,
    pub dismissed: bool,
}

impl UpdateInfo {
    /// A result that offers nothing to install.
    pub fn unavailable(status: UpdateStatus, current_version: &str) -> Self {
        Self {
            status,
            available: false,
            current_version: current_version.to_string(),
            latest_version: current_version.to_string(),
            url: None,
            download_url: None,
            notes: None,
            published_at: None,
            dismissed: false,
        }
    }
}
