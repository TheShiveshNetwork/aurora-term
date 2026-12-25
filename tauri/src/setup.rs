use std::error::Error;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use aurora_commands::{agent_environment, AppState};
use aurora_config::{ConfigManager, UiStateManager};
use aurora_core::{AppConfig, AppError};
use aurora_db::HistoryDb;
use aurora_files::FileWatchers;
use aurora_lsp::LspManager;
use aurora_lsp_fetch::LspInstaller;
use aurora_pty::PtyManager;
use aurora_sidecar::SidecarManager;
use tauri::{App, AppHandle, Manager};
use tokio::sync::mpsc::unbounded_channel;
use tokio::sync::RwLock;

use crate::{events, window};

const LSP_IDLE_CHECK_INTERVAL: Duration = Duration::from_secs(60);
const KEPT_LOG_FILES: usize = 7;

pub(crate) fn setup(app: &mut App) -> Result<(), Box<dyn Error>> {
    let log_dir = app.path().app_data_dir()?.join("logs");
    if let Err(e) = start_logging(&log_dir) {
        eprintln!("Cannot write logs to {}: {e}", log_dir.display());
    }

    let config_dir = app.path().app_config_dir()?;
    let state = create_state(app.handle(), &config_dir)?;
    app.manage(state);

    register_deep_link(app);
    window::customize_main_window(app)?;
    stop_idle_language_servers(app.handle().clone());
    start_agent(app.handle().clone(), log_dir);
    Ok(())
}

/// Print logs in development and write them to daily files otherwise.
fn start_logging(log_dir: &Path) -> Result<(), Box<dyn Error>> {
    if cfg!(debug_assertions) {
        tracing_subscriber::fmt().init();
        return Ok(());
    }
    let files = tracing_appender::rolling::Builder::new()
        .rotation(tracing_appender::rolling::Rotation::DAILY)
        // It deletes old files by this prefix, so the agent's must not match.
        .filename_prefix("aurora-app")
        .filename_suffix("log")
        .max_log_files(KEPT_LOG_FILES)
        .build(log_dir)?;
    tracing_subscriber::fmt()
        .with_ansi(false)
        .with_writer(files)
        .init();
    Ok(())
}

fn create_state(app: &AppHandle, config_dir: &Path) -> Result<AppState, AppError> {
    let ui_state = UiStateManager::load(config_dir);
    let project_dir = ui_state.state().last_project_dir.as_deref().map(Path::new);
    let mut config_manager = ConfigManager::new(config_dir, project_dir);
    let config = config_manager.load().unwrap_or_else(|e| {
        tracing::error!("Using the default config: {e}");
        AppConfig::default()
    });

    let (pty_events, received) = unbounded_channel();
    events::forward_pty_events(app.clone(), received);
    let (lsp_events, received) = unbounded_channel();
    events::forward_lsp_events(app.clone(), received);
    let (file_events, received) = unbounded_channel();
    events::forward_file_events(app.clone(), received);
    let (agent_crashes, received) = unbounded_channel();
    events::forward_agent_crashes(app.clone(), received);

    Ok(AppState {
        pty_manager: Arc::new(PtyManager::new(pty_events)),
        history: Arc::new(Mutex::new(HistoryDb::open(config_dir)?)),
        file_watchers: Arc::new(FileWatchers::new(file_events)),
        sidecar: Arc::new(SidecarManager::new(agent_crashes)?),
        lsp_manager: Arc::new(LspManager::new(lsp_events)),
        lsp_installer: LspInstaller::new(
            config_dir.join("lsp"),
            config.cloud.api_base_url.clone(),
        )?,
        config: RwLock::new(config),
        config_manager: tokio::sync::Mutex::new(config_manager),
        ui_state: tokio::sync::Mutex::new(ui_state),
    })
}

/// The website hands over a session through `aurora://` after a sign-in.
/// Development builds leave the scheme to the installed app.
fn register_deep_link(app: &App) {
    if cfg!(debug_assertions) {
        return;
    }
    use tauri_plugin_deep_link::DeepLinkExt;
    if let Err(e) = app.deep_link().register("aurora") {
        tracing::error!("Failed to register the aurora:// scheme: {e}");
    }
}

fn stop_idle_language_servers(app: AppHandle) {
    let lsp_manager = app.state::<AppState>().lsp_manager.clone();
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(LSP_IDLE_CHECK_INTERVAL);
        loop {
            interval.tick().await;
            lsp_manager.stop_idle();
        }
    });
}

fn start_agent(app: AppHandle, log_dir: std::path::PathBuf) {
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        let config = state.config.read().await.clone();
        let environment = tauri::async_runtime::spawn_blocking(move || {
            let mut environment = agent_environment(&config);
            environment.extend(log_environment(&log_dir));
            environment
        });
        let started = match environment.await {
            Ok(environment) => state.sidecar.start(&environment).await,
            Err(e) => Err(AppError::Sidecar(e.to_string())),
        };
        if let Err(e) = started {
            tracing::error!("Failed to start aurora-agent: {e}");
        }
    });
}

fn log_environment(log_dir: &Path) -> Vec<(String, String)> {
    let level = std::env::var("LOG_LEVEL").unwrap_or_else(|_| "debug".to_string());
    let pretty = if cfg!(debug_assertions) { "1" } else { "0" };
    let mut environment = vec![
        ("LOG_LEVEL".to_string(), level),
        ("LOG_PRETTY".to_string(), pretty.to_string()),
    ];
    match aurora_sidecar::prepare_log_file(log_dir) {
        Ok(file) => environment.push((
            "LOG_FILE_PATH".to_string(),
            file.to_string_lossy().into_owned(),
        )),
        Err(e) => tracing::warn!("The agent will not write a log file: {e}"),
    }
    environment
}
