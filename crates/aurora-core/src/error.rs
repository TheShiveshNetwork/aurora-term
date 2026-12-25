/// Unified error type for the whole workspace. Errors of external crates are
/// converted where they occur, so this crate does not depend on them.
#[derive(Debug, thiserror::Error, serde::Serialize)]
pub enum AppError {
    #[error("PTY error: {0}")]
    Pty(String),
    #[error("AI error: {0}")]
    Ai(String),
    #[error("Database error: {0}")]
    Db(String),
    #[error("Config error: {0}")]
    Config(String),
    #[error("IO error: {0}")]
    Io(String),
    #[error("Sidecar error: {0}")]
    Sidecar(String),
    #[error("LSP error: {0}")]
    Lsp(String),
    #[error("Update error: {0}")]
    Update(String),
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e.to_string())
    }
}
