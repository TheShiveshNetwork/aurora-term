use std::net::TcpListener;
use std::process::Stdio;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use aurora_core::AppError;
use tokio::process::Child;
use tokio::sync::mpsc::UnboundedSender;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::client::SidecarClient;
use crate::launch::agent_command;

/// In development the agent is compiled on start, which takes a while.
const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);
const HEALTH_POLL_INTERVAL: Duration = Duration::from_millis(250);
const HEALTH_TIMEOUT: Duration = Duration::from_secs(2);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);

/// The agent reads the token it must require from every request here.
const TOKEN_VARIABLE: &str = "AURORA_AGENT_TOKEN";

struct Running {
    client: SidecarClient,
    stop: oneshot::Sender<()>,
    supervisor: JoinHandle<()>,
}

type RunningSlot = Arc<Mutex<Option<Running>>>;

/// Owns the one agent process that all windows share.
pub struct SidecarManager {
    http: reqwest::Client,
    /// Held while the agent starts, so requests made meanwhile wait for it.
    starting: tokio::sync::Mutex<()>,
    running: RunningSlot,
    crashed: UnboundedSender<()>,
}

impl SidecarManager {
    /// `crashed` is notified whenever the agent fails to start or dies.
    pub fn new(crashed: UnboundedSender<()>) -> Result<Self, AppError> {
        let http = reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(CONNECT_TIMEOUT)
            .build()
            .map_err(|e| AppError::Sidecar(format!("Failed to create the HTTP client: {e}")))?;
        Ok(Self {
            http,
            starting: tokio::sync::Mutex::new(()),
            running: RunningSlot::default(),
            crashed,
        })
    }

    /// A client for the running agent, waiting for it if it is still starting.
    pub async fn client(&self) -> Result<SidecarClient, AppError> {
        let _starting = self.starting.lock().await;
        self.current_client()
            .ok_or_else(|| AppError::Sidecar("aurora-agent is not running".to_string()))
    }

    /// Start the agent and wait until it answers. Does nothing if it runs.
    pub async fn start(&self, environment: &[(String, String)]) -> Result<(), AppError> {
        let _starting = self.starting.lock().await;
        if self.current_client().is_some() {
            return Ok(());
        }
        let result = match self.spawn(environment) {
            Ok(client) => self.wait_until_healthy(&client).await,
            Err(e) => Err(e),
        };
        if result.is_err() {
            self.stop().await;
            let _ = self.crashed.send(());
        }
        result
    }

    /// Stop the agent and everything it started.
    pub async fn stop(&self) {
        let running = lock(&self.running).take();
        if let Some(running) = running {
            let _ = running.stop.send(());
            let _ = running.supervisor.await;
        }
    }

    fn current_client(&self) -> Option<SidecarClient> {
        lock(&self.running)
            .as_ref()
            .map(|running| running.client.clone())
    }

    fn spawn(&self, environment: &[(String, String)]) -> Result<SidecarClient, AppError> {
        let port = free_port()?;
        let token = uuid::Uuid::new_v4().to_string();
        let client = SidecarClient::new(self.http.clone(), port, token.clone())?;

        let mut command = agent_command(port)?;
        command
            .envs(environment.iter().map(|(key, value)| (key, value)))
            .env(TOKEN_VARIABLE, token)
            // The agent ends when this pipe closes, which happens even if the
            // app is killed and cannot stop it.
            .stdin(Stdio::piped())
            .kill_on_drop(true);
        // A bundled agent writes its own log file.
        if !cfg!(debug_assertions) {
            command.stdout(Stdio::null()).stderr(Stdio::null());
        }
        aurora_process::run_in_background(command.as_std_mut());
        let child = command
            .spawn()
            .map_err(|e| AppError::Sidecar(format!("Failed to start aurora-agent: {e}")))?;

        // Locked until the process is registered, so the supervisor cannot look
        // for it too early.
        let mut running = lock(&self.running);
        let (stop, stop_requested) = oneshot::channel();
        let supervisor = tokio::spawn(supervise(
            child,
            client.token().to_string(),
            stop_requested,
            self.running.clone(),
            self.crashed.clone(),
        ));
        *running = Some(Running {
            client: client.clone(),
            stop,
            supervisor,
        });
        Ok(client)
    }

    async fn wait_until_healthy(&self, client: &SidecarClient) -> Result<(), AppError> {
        let healthy = async {
            while self.current_client().is_some() {
                let health =
                    client.get::<serde_json::Value>(&["global", "health"], &[], HEALTH_TIMEOUT);
                if health.await.is_ok() {
                    return Ok(());
                }
                tokio::time::sleep(HEALTH_POLL_INTERVAL).await;
            }
            Err(AppError::Sidecar(
                "aurora-agent exited while starting".to_string(),
            ))
        };
        tokio::time::timeout(STARTUP_TIMEOUT, healthy)
            .await
            .unwrap_or_else(|_| {
                Err(AppError::Sidecar(
                    "aurora-agent did not become healthy in time".to_string(),
                ))
            })
    }
}

/// Wait for the agent to exit or for a request to stop it. An unexpected exit
/// clears the slot, so the agent can be started again.
async fn supervise(
    mut child: Child,
    token: String,
    stop_requested: oneshot::Receiver<()>,
    slot: RunningSlot,
    crashed: UnboundedSender<()>,
) {
    // Waiting would close it otherwise.
    let _lifeline = child.stdin.take();
    let exit = tokio::select! {
        exit = child.wait() => exit,
        _ = stop_requested => {
            if let Err(e) = aurora_process::kill_tree(&mut child).await {
                tracing::error!("Failed to stop aurora-agent: {e}");
            }
            return;
        }
    };
    match exit {
        Ok(status) => tracing::warn!("aurora-agent exited unexpectedly: {status}"),
        Err(e) => tracing::error!("Failed to wait for aurora-agent: {e}"),
    }
    let mut running = lock(&slot);
    if running
        .as_ref()
        .is_some_and(|running| running.client.token() == token)
    {
        *running = None;
        let _ = crashed.send(());
    }
}

fn lock(slot: &RunningSlot) -> MutexGuard<'_, Option<Running>> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

fn free_port() -> Result<u16, AppError> {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map(|address| address.port())
        .map_err(|e| AppError::Sidecar(format!("Failed to find a free port: {e}")))
}
