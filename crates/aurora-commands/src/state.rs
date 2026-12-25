use std::sync::{Arc, PoisonError};

use aurora_config::{ConfigManager, UiStateManager};
use aurora_core::{AppConfig, AppError};
use aurora_db::HistoryDb;
use aurora_files::FileWatchers;
use aurora_lsp::LspManager;
use aurora_lsp_fetch::LspInstaller;
use aurora_pty::PtyManager;
use aurora_sidecar::SidecarManager;
use tokio::sync::{Mutex, RwLock};

use crate::blocking::run_blocking;

/// What all windows share.
pub struct AppState {
    pub pty_manager: Arc<PtyManager>,
    pub history: Arc<std::sync::Mutex<HistoryDb>>,
    /// The effective config, kept in step with `config_manager`.
    pub config: RwLock<AppConfig>,
    pub config_manager: Mutex<ConfigManager>,
    pub ui_state: Mutex<UiStateManager>,
    pub file_watchers: Arc<FileWatchers>,
    pub sidecar: Arc<SidecarManager>,
    pub lsp_manager: Arc<LspManager>,
    pub lsp_installer: LspInstaller,
}

impl AppState {
    pub(crate) async fn with_history<T: Send + 'static>(
        &self,
        work: impl FnOnce(&HistoryDb) -> Result<T, AppError> + Send + 'static,
    ) -> Result<T, AppError> {
        let history = self.history.clone();
        run_blocking(move || work(&history.lock().unwrap_or_else(PoisonError::into_inner))).await
    }
}
