use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use aurora_core::AppError;
use portable_pty::CommandBuilder;
use tokio::sync::mpsc::UnboundedSender;

use crate::session::{PtyEvent, PtySession, SessionInfo};
use crate::shell::{default_cwd, resolve_shell};
use crate::watchdog::Watchdog;

pub struct SpawnOptions {
    /// Who starts the shell: the label of a window.
    pub owner: String,
    /// Shell to run. Empty for the platform default.
    pub shell: String,
    pub args: Vec<String>,
    pub env: HashMap<String, String>,
    pub cwd: Option<String>,
}

/// Owns the running shells and reports what they do through one channel.
pub struct PtyManager {
    sessions: Mutex<HashMap<String, PtySession>>,
    events: UnboundedSender<PtyEvent>,
    watchdog: Watchdog,
}

impl PtyManager {
    pub fn new(events: UnboundedSender<PtyEvent>) -> Self {
        Self {
            sessions: Mutex::default(),
            events,
            watchdog: Watchdog::default(),
        }
    }

    pub fn spawn(&self, session_id: String, options: SpawnOptions) -> Result<(), AppError> {
        let mut command = CommandBuilder::new(resolve_shell(&options.shell));
        command.args(&options.args);
        match options.cwd.filter(|cwd| !cwd.is_empty()) {
            Some(cwd) => command.cwd(cwd),
            None => command.cwd(default_cwd()?),
        }
        for (key, value) in options.env {
            command.env(key, value);
        }
        // The frontend renders with xterm.js, whatever the app was started from.
        command.env("TERM", "xterm-256color");

        let session = PtySession::spawn(
            Arc::new(SessionInfo {
                id: session_id.clone(),
                owner: options.owner,
            }),
            command,
            self.events.clone(),
            &self.watchdog,
        )?;
        let replaced = self.sessions().insert(session_id, session);
        drop(replaced);
        Ok(())
    }

    /// Queue input for a shell. Never blocks.
    pub fn write(&self, session_id: &str, data: String) -> Result<(), AppError> {
        self.sessions()
            .get(session_id)
            .ok_or_else(|| not_found(session_id))?
            .write(data)
    }

    pub fn resize(&self, session_id: &str, cols: u16, rows: u16) -> Result<(), AppError> {
        self.sessions()
            .get(session_id)
            .ok_or_else(|| not_found(session_id))?
            .resize(cols, rows)
    }

    pub fn kill(&self, session_id: &str) -> Result<(), AppError> {
        let session = self.sessions().remove(session_id);
        session.map(drop).ok_or_else(|| not_found(session_id))
    }

    /// End all shells that `owner` started.
    pub fn kill_owned_by(&self, owner: &str) {
        let ended: Vec<PtySession> = {
            let mut sessions = self.sessions();
            let (ended, kept) = std::mem::take(&mut *sessions)
                .into_iter()
                .partition::<HashMap<_, _>, _>(|(_, session)| session.info.owner == owner);
            *sessions = kept;
            ended.into_values().collect()
        };
        drop(ended);
    }

    /// Sessions must be dropped after this lock, because closing a terminal can
    /// block for a moment.
    fn sessions(&self) -> MutexGuard<'_, HashMap<String, PtySession>> {
        self.sessions.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn not_found(session_id: &str) -> AppError {
    AppError::Pty(format!("PTY session not found: {session_id}"))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver};

    use super::*;
    use crate::session::PtyEventKind;

    fn start_shell() -> (PtyManager, UnboundedReceiver<PtyEvent>) {
        let (sender, receiver) = unbounded_channel();
        let manager = PtyManager::new(sender);
        let options = SpawnOptions {
            owner: "main".to_string(),
            shell: String::new(),
            args: Vec::new(),
            env: HashMap::new(),
            cwd: None,
        };
        manager.spawn("test".to_string(), options).unwrap();
        (manager, receiver)
    }

    async fn wait_for(
        receiver: &mut UnboundedReceiver<PtyEvent>,
        mut is_match: impl FnMut(&PtyEvent) -> bool,
    ) -> PtyEvent {
        tokio::time::timeout(Duration::from_secs(20), async {
            loop {
                let event = receiver.recv().await.expect("event channel closed");
                if is_match(&event) {
                    return event;
                }
            }
        })
        .await
        .expect("timed out waiting for a PTY event")
    }

    #[tokio::test]
    async fn output_is_forwarded() {
        let (manager, mut receiver) = start_shell();
        manager
            .write("test", "echo hello_pty\r\n".to_string())
            .unwrap();
        wait_for(
            &mut receiver,
            |event| matches!(&event.kind, PtyEventKind::Data(data) if data.contains("hello_pty")),
        )
        .await;
    }

    #[tokio::test]
    async fn exit_reports_the_shells_exit_code() {
        let (manager, mut receiver) = start_shell();
        manager.write("test", "exit 7\r\n".to_string()).unwrap();
        let event = wait_for(&mut receiver, |event| {
            matches!(event.kind, PtyEventKind::Exit(_))
        })
        .await;
        assert!(event.kind == PtyEventKind::Exit(7));
    }

    #[tokio::test]
    async fn killing_a_session_ends_its_shell() {
        let (manager, mut receiver) = start_shell();
        manager.kill("test").unwrap();
        wait_for(&mut receiver, |event| {
            matches!(event.kind, PtyEventKind::Exit(_))
        })
        .await;
        assert!(manager.write("test", "echo".to_string()).is_err());
    }

    #[tokio::test]
    async fn only_the_shells_of_an_owner_are_ended() {
        let (manager, _receiver) = start_shell();
        manager.kill_owned_by("other");
        manager.resize("test", 100, 30).unwrap();
        manager.kill_owned_by("main");
        assert!(manager.resize("test", 100, 30).is_err());
    }
}
