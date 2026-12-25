//! Runs language servers that are already installed and carries their JSON-RPC
//! messages. One server is shared by all files of a language in a project.

mod framing;
mod manager;

pub use manager::{LspEvent, LspEventKind, LspManager};
