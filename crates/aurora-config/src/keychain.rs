//! Provider API keys in the OS keychain.

use aurora_core::AppError;
use keyring::Entry;

const SERVICE_NAME: &str = "aurora-term";

fn entry(provider: &str) -> Result<Entry, AppError> {
    Entry::new(SERVICE_NAME, &format!("{provider}_api_key"))
        .map_err(|e| AppError::Config(format!("Keychain access error: {e}")))
}

pub fn save_api_key(provider: &str, key: &str) -> Result<(), AppError> {
    entry(provider)?
        .set_password(key)
        .map_err(|e| AppError::Config(format!("Failed to save the API key: {e}")))
}

/// The stored key, or `None` when the provider has none.
pub fn get_api_key(provider: &str) -> Result<Option<String>, AppError> {
    match entry(provider)?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(AppError::Config(format!("Keychain read error: {e}"))),
    }
}

/// Delete the stored key. Succeeds when there is none.
pub fn delete_api_key(provider: &str) -> Result<(), AppError> {
    match entry(provider)?.delete_password() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::Config(format!(
            "Failed to delete the API key: {e}"
        ))),
    }
}
