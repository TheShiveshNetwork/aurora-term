//! Detects whether a foreground command is running inside a shell by looking at
//! the shell's child processes. Terminal output cannot tell: a shell stays
//! silent while its child runs, and the prompt only returns afterwards.

use std::collections::{HashMap, HashSet};
use std::ffi::OsStr;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use aurora_core::AppError;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
use tokio::sync::mpsc::UnboundedSender;

use crate::session::{spawn_thread, PtyEvent, PtyEventKind, SessionInfo};

const POLL_INTERVAL: Duration = Duration::from_millis(300);

/// Console infrastructure that appears below a shell but is never a user
/// command.
const INFRASTRUCTURE: &[&str] = &["conhost.exe", "openconsole.exe", "windowsterminal.exe"];

struct WatchedShell {
    session: Arc<SessionInfo>,
    events: UnboundedSender<PtyEvent>,
    busy: Option<bool>,
}

impl WatchedShell {
    fn set_busy(&mut self, busy: bool) {
        if self.busy != Some(busy) {
            self.busy = Some(busy);
            let _ = self.events.send(PtyEvent {
                session: self.session.clone(),
                kind: PtyEventKind::Busy(busy),
            });
        }
    }
}

#[derive(Default)]
struct WatchdogState {
    shells: HashMap<u32, WatchedShell>,
    is_polling: bool,
}

/// Watches every shell from one thread, because each poll reads the whole
/// process table. The thread ends when the last shell is gone.
#[derive(Clone, Default)]
pub(crate) struct Watchdog {
    state: Arc<Mutex<WatchdogState>>,
}

impl Watchdog {
    pub(crate) fn watch(
        &self,
        shell_pid: u32,
        session: Arc<SessionInfo>,
        events: UnboundedSender<PtyEvent>,
    ) -> Result<(), AppError> {
        let mut state = self.lock();
        if !state.is_polling {
            let watchdog = self.clone();
            spawn_thread("pty-watchdog", move || watchdog.poll())?;
            state.is_polling = true;
        }
        state.shells.insert(
            shell_pid,
            WatchedShell {
                session,
                events,
                busy: None,
            },
        );
        Ok(())
    }

    pub(crate) fn unwatch(&self, shell_pid: u32) {
        if let Some(mut shell) = self.lock().shells.remove(&shell_pid) {
            shell.set_busy(false);
        }
    }

    fn poll(&self) {
        let mut system = System::new();
        loop {
            {
                let mut state = self.lock();
                if state.shells.is_empty() {
                    state.is_polling = false;
                    return;
                }
            }
            system.refresh_processes_specifics(ProcessesToUpdate::All, ProcessRefreshKind::new());
            let parents: HashSet<u32> = system
                .processes()
                .values()
                .filter(|process| !is_infrastructure(process.name()))
                .filter_map(|process| process.parent())
                .map(|parent| parent.as_u32())
                .collect();
            for (shell_pid, shell) in &mut self.lock().shells {
                shell.set_busy(parents.contains(shell_pid));
            }
            std::thread::sleep(POLL_INTERVAL);
        }
    }

    fn lock(&self) -> MutexGuard<'_, WatchdogState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn is_infrastructure(name: &OsStr) -> bool {
    INFRASTRUCTURE
        .iter()
        .any(|infrastructure| name.eq_ignore_ascii_case(infrastructure))
}
