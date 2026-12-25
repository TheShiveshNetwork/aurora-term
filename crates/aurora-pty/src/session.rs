use std::fmt::Display;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::Duration;

use aurora_core::AppError;
use portable_pty::{Child, ChildKiller, CommandBuilder, MasterPty, PtySize};
use tokio::sync::mpsc::UnboundedSender;

use crate::decoder::Utf8Decoder;
use crate::watchdog::Watchdog;

/// How long to wait for the last output after the shell exits. Windows keeps
/// the pipe open until the PTY is closed, and on Unix a background job may hold
/// it, so end-of-file alone cannot mark the end of a session.
const FINAL_OUTPUT_TIMEOUT: Duration = Duration::from_millis(300);

#[derive(Debug, Clone)]
pub struct PtyEvent {
    pub session: Arc<SessionInfo>,
    pub kind: PtyEventKind,
}

#[derive(Debug)]
pub struct SessionInfo {
    pub id: String,
    /// Who started the shell: the label of a window.
    pub owner: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PtyEventKind {
    Data(String),
    /// The shell ended with this exit code.
    Exit(i32),
    /// A foreground process inside the shell started or finished.
    Busy(bool),
}

/// A running shell. Dropping it closes the PTY and ends the shell.
pub(crate) struct PtySession {
    pub(crate) info: Arc<SessionInfo>,
    master: Box<dyn MasterPty + Send>,
    input: Sender<String>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    exited: Arc<AtomicBool>,
}

impl PtySession {
    pub(crate) fn spawn(
        info: Arc<SessionInfo>,
        command: CommandBuilder,
        events: UnboundedSender<PtyEvent>,
        watchdog: &Watchdog,
    ) -> Result<Self, AppError> {
        let error =
            |action: &str, e: &dyn Display| AppError::Pty(format!("Failed to {action}: {e}"));

        let pair = portable_pty::native_pty_system()
            .openpty(PtySize::default())
            .map_err(|e| error("open PTY", &e))?;
        let reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| error("clone the PTY reader", &e))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| error("take the PTY writer", &e))?;
        let child = pair
            .slave
            .spawn_command(command)
            .map_err(|e| error("start the shell", &e))?;

        let exited = Arc::new(AtomicBool::new(false));
        let (input, pending_input) = channel();
        let session = Self {
            info: info.clone(),
            master: pair.master,
            input,
            killer: child.clone_killer(),
            exited: exited.clone(),
        };
        if let Some(shell_pid) = child.process_id() {
            watchdog.watch(shell_pid, info.clone(), events.clone())?;
        }
        spawn_thread("pty-writer", move || write_input(writer, &pending_input))?;
        let (reader_alive, reader_done) = channel::<()>();
        spawn_thread("pty-reader", {
            let info = info.clone();
            let events = events.clone();
            move || forward_output(reader, &info, &events, reader_alive)
        })?;
        spawn_thread("pty-wait", {
            let watchdog = watchdog.clone();
            move || {
                let exit_code = wait_for_exit(child, &watchdog);
                exited.store(true, Ordering::Release);
                let _ = reader_done.recv_timeout(FINAL_OUTPUT_TIMEOUT);
                let _ = events.send(PtyEvent {
                    session: info,
                    kind: PtyEventKind::Exit(exit_code),
                });
            }
        })?;
        Ok(session)
    }

    /// Queue input for the shell.
    pub(crate) fn write(&self, data: String) -> Result<(), AppError> {
        self.input
            .send(data)
            .map_err(|_| AppError::Pty("The shell no longer accepts input".to_string()))
    }

    pub(crate) fn resize(&self, cols: u16, rows: u16) -> Result<(), AppError> {
        self.master
            .resize(PtySize {
                cols,
                rows,
                ..PtySize::default()
            })
            .map_err(|e| AppError::Pty(format!("Failed to resize PTY: {e}")))
    }
}

impl Drop for PtySession {
    fn drop(&mut self) {
        // On Unix, the id of an exited process can belong to another one by now.
        if !self.exited.load(Ordering::Acquire) {
            let _ = self.killer.kill();
        }
    }
}

/// These threads block for the whole life of a shell, so they must not occupy
/// tokio's blocking pool.
pub(crate) fn spawn_thread(
    name: &str,
    run: impl FnOnce() + Send + 'static,
) -> Result<(), AppError> {
    std::thread::Builder::new()
        .name(name.to_string())
        .spawn(run)
        .map(drop)
        .map_err(|e| AppError::Pty(format!("Failed to start the {name} thread: {e}")))
}

/// Waiting reaps the process, which keeps exited shells from piling up as
/// zombies on Unix.
fn wait_for_exit(mut child: Box<dyn Child + Send + Sync>, watchdog: &Watchdog) -> i32 {
    let shell_pid = child.process_id();
    let exit_code = match child.wait() {
        Ok(status) => i32::try_from(status.exit_code()).unwrap_or(-1),
        Err(e) => {
            tracing::error!("Failed to wait for the shell: {e}");
            -1
        }
    };
    if let Some(shell_pid) = shell_pid {
        watchdog.unwatch(shell_pid);
    }
    exit_code
}

/// Has a thread of its own, because a write blocks while the program in the
/// shell does not read.
fn write_input(mut writer: Box<dyn Write + Send>, input: &Receiver<String>) {
    for data in input {
        let written = writer
            .write_all(data.as_bytes())
            .and_then(|()| writer.flush());
        if let Err(e) = written {
            tracing::warn!("Failed to write to the shell: {e}");
            return;
        }
    }
}

/// `_alive` is dropped when the output ends, which tells the waiting thread that
/// everything has been forwarded.
fn forward_output(
    mut reader: Box<dyn Read + Send>,
    session: &Arc<SessionInfo>,
    events: &UnboundedSender<PtyEvent>,
    _alive: Sender<()>,
) {
    let mut buffer = [0u8; 8192];
    let mut decoder = Utf8Decoder::default();
    loop {
        let length = match reader.read(&mut buffer) {
            Ok(0) => break,
            Ok(length) => length,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            // Linux reports EIO here when the shell side closes.
            Err(_) => break,
        };
        let data = decoder.decode(&buffer[..length]);
        if data.is_empty() {
            continue;
        }
        let event = PtyEvent {
            session: session.clone(),
            kind: PtyEventKind::Data(data),
        };
        if events.send(event).is_err() {
            break;
        }
    }
}
