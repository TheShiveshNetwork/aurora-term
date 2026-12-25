use std::path::PathBuf;

/// How to launch an installed language server. Produced by `aurora-lsp-fetch`
/// and run by `aurora-lsp`, which do not depend on each other.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ServerCommand {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub environment: Vec<(String, String)>,
}
