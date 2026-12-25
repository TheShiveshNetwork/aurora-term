use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use aurora_core::lsp::ServerCommand;
use aurora_core::AppError;
use tokio::io::BufReader;
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::mpsc::UnboundedSender;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::framing::{read_message, write_message};

/// Servers that can take hundreds of megabytes on a real project.
const HEAVY_LANGUAGES: &[&str] = &[
    "rust", "go", "c", "cpp", "java", "csharp", "haskell", "scala", "clojure", "kotlin", "lua",
    "swift", "elixir", "r",
];
/// Starting one more heavy server stops the least recently used one.
const MAX_HEAVY_SERVERS: usize = 3;
const HEAVY_IDLE_TIMEOUT: Duration = Duration::from_secs(3 * 60);
const LIGHT_IDLE_TIMEOUT: Duration = Duration::from_secs(10 * 60);

/// A server that crashed this often within the window is not started again
/// until the window has passed.
const MAX_CRASHES: usize = 3;
const CRASH_WINDOW: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Clone, serde::Serialize)]
pub struct LspEvent {
    /// Who started the server: the label of a window.
    #[serde(skip)]
    pub owner: Arc<str>,
    pub server_key: String,
    #[serde(flatten)]
    pub kind: LspEventKind,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LspEventKind {
    Message {
        message: String,
    },
    /// The server died. Starting it again is worth a try.
    Crashed,
    /// The server was stopped to save memory. It can be started when needed.
    Evicted,
}

struct Server {
    id: u64,
    owner: Arc<str>,
    heavy: bool,
    last_used: Instant,
    stdin: Arc<tokio::sync::Mutex<ChildStdin>>,
    stop: oneshot::Sender<()>,
}

#[derive(Default)]
struct State {
    running: HashMap<String, Server>,
    crashes: HashMap<String, Vec<Instant>>,
    /// Also of servers that were told to stop and still have to end.
    supervisors: Vec<JoinHandle<()>>,
}

pub struct LspManager {
    state: Arc<Mutex<State>>,
    /// Held while a server starts, so that none starts twice and the limit on
    /// heavy servers holds. Messages to running servers are not blocked.
    starting: Mutex<()>,
    next_id: AtomicU64,
    events: UnboundedSender<LspEvent>,
}

impl LspManager {
    pub fn new(events: UnboundedSender<LspEvent>) -> Self {
        Self {
            state: Arc::default(),
            starting: Mutex::new(()),
            next_id: AtomicU64::new(0),
            events,
        }
    }

    /// Start the server of `language_id` for the project at `root`, unless it
    /// runs already. Returns the key that addresses it. Needs a tokio runtime.
    ///
    /// Owners never share a server: the protocol allows one client per server,
    /// and the replies to several would be mixed up.
    pub fn start(
        &self,
        owner: &str,
        language_id: &str,
        root: &Path,
        command: &ServerCommand,
    ) -> Result<String, AppError> {
        let server_key = format!("{language_id}|{}|{owner}", root.display());
        let _starting = self.starting.lock().unwrap_or_else(PoisonError::into_inner);
        {
            let mut state = lock(&self.state);
            if let Some(server) = state.running.get_mut(&server_key) {
                server.last_used = Instant::now();
                return Ok(server_key);
            }
            if state.recent_crashes(&server_key) >= MAX_CRASHES {
                return Err(AppError::Lsp(format!(
                    "The {language_id} language server keeps crashing"
                )));
            }
        }

        let heavy = HEAVY_LANGUAGES.contains(&language_id);
        if heavy {
            self.make_room_for_heavy_server();
        }
        let mut child = launch(command, root)?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(AppError::Lsp("The server has no stdio".to_string()));
        };

        // Locked until the server is registered, so its supervisor cannot look
        // for it too early.
        let mut state = lock(&self.state);
        let owner: Arc<str> = owner.into();
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (stop, stop_requested) = oneshot::channel();
        let supervisor = tokio::spawn(supervise(
            child,
            stdout,
            stop_requested,
            id,
            owner.clone(),
            server_key.clone(),
            self.state.clone(),
            self.events.clone(),
        ));
        state.running.insert(
            server_key.clone(),
            Server {
                id,
                owner,
                heavy,
                last_used: Instant::now(),
                stdin: Arc::new(tokio::sync::Mutex::new(stdin)),
                stop,
            },
        );
        state.supervisors.retain(|task| !task.is_finished());
        state.supervisors.push(supervisor);
        tracing::info!("Language server started: {server_key}");
        Ok(server_key)
    }

    /// Send one JSON-RPC message.
    pub async fn send(&self, server_key: &str, message: &str) -> Result<(), AppError> {
        let stdin = {
            let mut state = lock(&self.state);
            let server = state.running.get_mut(server_key).ok_or_else(|| {
                AppError::Lsp(format!("Language server is not running: {server_key}"))
            })?;
            server.last_used = Instant::now();
            server.stdin.clone()
        };
        let mut stdin = stdin.lock().await;
        write_message(&mut *stdin, message)
            .await
            .map_err(|e| AppError::Lsp(format!("Failed to write to {server_key}: {e}")))
    }

    /// Stop all servers and wait until their processes are gone.
    pub async fn stop_all(&self) {
        let supervisors = {
            let mut state = lock(&self.state);
            state.stop_matching(|_| true);
            std::mem::take(&mut state.supervisors)
        };
        for supervisor in supervisors {
            let _ = supervisor.await;
        }
    }

    pub fn stop_owned_by(&self, owner: &str) {
        lock(&self.state).stop_matching(|server| *server.owner == *owner);
    }

    /// Stop servers that have not been used for a while.
    pub fn stop_idle(&self) {
        let now = Instant::now();
        let idle: Vec<String> = lock(&self.state)
            .running
            .iter()
            .filter(|(_, server)| {
                let timeout = if server.heavy {
                    HEAVY_IDLE_TIMEOUT
                } else {
                    LIGHT_IDLE_TIMEOUT
                };
                now.duration_since(server.last_used) > timeout
            })
            .map(|(key, _)| key.clone())
            .collect();
        for server_key in idle {
            self.evict(server_key);
        }
    }

    fn make_room_for_heavy_server(&self) {
        let mut heavy: Vec<(Instant, String)> = lock(&self.state)
            .running
            .iter()
            .filter(|(_, server)| server.heavy)
            .map(|(key, server)| (server.last_used, key.clone()))
            .collect();
        heavy.sort();
        let excess = (heavy.len() + 1).saturating_sub(MAX_HEAVY_SERVERS);
        for (_, server_key) in heavy.into_iter().take(excess) {
            self.evict(server_key);
        }
    }

    fn evict(&self, server_key: String) {
        let server = lock(&self.state).running.remove(&server_key);
        if let Some(server) = server {
            let _ = server.stop.send(());
            tracing::info!("Language server evicted: {server_key}");
            let _ = self.events.send(LspEvent {
                owner: server.owner,
                server_key,
                kind: LspEventKind::Evicted,
            });
        }
    }
}

impl State {
    fn stop_matching(&mut self, matches: impl Fn(&Server) -> bool) {
        let keys: Vec<String> = self
            .running
            .iter()
            .filter(|(_, server)| matches(server))
            .map(|(key, _)| key.clone())
            .collect();
        for server in keys.iter().filter_map(|key| self.running.remove(key)) {
            let _ = server.stop.send(());
        }
    }

    fn recent_crashes(&mut self, server_key: &str) -> usize {
        let Some(crashes) = self.crashes.get_mut(server_key) else {
            return 0;
        };
        crashes.retain(|crash| crash.elapsed() < CRASH_WINDOW);
        let count = crashes.len();
        if count == 0 {
            self.crashes.remove(server_key);
        }
        count
    }
}

fn lock(state: &Mutex<State>) -> MutexGuard<'_, State> {
    state.lock().unwrap_or_else(PoisonError::into_inner)
}

fn launch(server: &ServerCommand, root: &Path) -> Result<Child, AppError> {
    let mut command = Command::new(&server.program);
    command
        .args(&server.args)
        .envs(server.environment.iter().map(|(name, value)| (name, value)))
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    aurora_process::run_in_background(command.as_std_mut());
    command
        .spawn()
        .map_err(|e| AppError::Lsp(format!("Failed to start {}: {e}", server.program.display())))
}

/// Forward the server's messages until it exits, breaks the protocol or is
/// asked to stop, then make sure that its processes are gone.
#[allow(clippy::too_many_arguments)]
async fn supervise(
    mut child: Child,
    stdout: ChildStdout,
    stop_requested: oneshot::Receiver<()>,
    id: u64,
    owner: Arc<str>,
    server_key: String,
    state: Arc<Mutex<State>>,
    events: UnboundedSender<LspEvent>,
) {
    let stopped = tokio::select! {
        () = forward_messages(stdout, &owner, &server_key, &events) => false,
        _ = stop_requested => true,
    };
    if let Err(e) = aurora_process::kill_tree(&mut child).await {
        tracing::warn!("Failed to stop {server_key}: {e}");
    }
    if stopped {
        return;
    }

    let mut state = lock(&state);
    let is_current = state
        .running
        .get(&server_key)
        .is_some_and(|server| server.id == id);
    if is_current {
        state.running.remove(&server_key);
        let crashes = state.crashes.entry(server_key.clone()).or_default();
        crashes.push(Instant::now());
        tracing::warn!("Language server crashed: {server_key}");
        let _ = events.send(LspEvent {
            owner,
            server_key,
            kind: LspEventKind::Crashed,
        });
    }
}

async fn forward_messages(
    stdout: ChildStdout,
    owner: &Arc<str>,
    server_key: &str,
    events: &UnboundedSender<LspEvent>,
) {
    let mut reader = BufReader::new(stdout);
    loop {
        match read_message(&mut reader).await {
            Ok(Some(message)) => {
                let event = LspEvent {
                    owner: owner.clone(),
                    server_key: server_key.to_string(),
                    kind: LspEventKind::Message { message },
                };
                if events.send(event).is_err() {
                    return;
                }
            }
            Ok(None) => return,
            Err(e) => {
                tracing::warn!("Unreadable output from {server_key}: {e}");
                return;
            }
        }
    }
}
