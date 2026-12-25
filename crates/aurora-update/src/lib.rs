//! Finds new releases in the backend's feed and runs their installer.

mod feed;
mod install;

pub use feed::check;
pub use install::install;

use std::time::Duration;

use aurora_core::AppError;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// Limits the time without any progress, as an installer may take minutes.
const READ_TIMEOUT: Duration = Duration::from_secs(30);

/// Downloads end up being executed, so plain http is refused, redirects
/// included.
fn http_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .https_only(true)
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .build()
        .map_err(|e| AppError::Update(format!("Failed to create the HTTP client: {e}")))
}
