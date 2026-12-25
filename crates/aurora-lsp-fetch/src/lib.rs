//! Installs language servers. Each one is built in CI, published as an archive
//! and described by a manifest (see `aurora-lsp-bundles`), so all of them are
//! installed the same way.

mod archive;
mod download;
mod installer;
mod manifest;
mod node_runtime;
mod platform;

pub use installer::LspInstaller;
