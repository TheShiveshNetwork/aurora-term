//! The aurora-agent sidecar: starting, watching and stopping its process, and
//! talking to its local HTTP API.

pub mod api;
mod client;
mod launch;
mod logs;
mod manager;

pub use client::SidecarClient;
pub use logs::prepare_log_file;
pub use manager::SidecarManager;
