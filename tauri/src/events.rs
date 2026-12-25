//! Forwards what the library crates report to the windows.

use std::sync::Arc;
use std::time::Duration;

use aurora_commands::{GitChanged, RenamedFile};
use aurora_files::{FileChange, FileEvent, RepositoryChange};
use aurora_lsp::LspEvent;
use aurora_pty::{PtyEvent, PtyEventKind, SessionInfo};
use serde_json::json;
use tauri::async_runtime::spawn;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc::UnboundedReceiver;

/// Terminal output arrives in many small pieces. It is sent at most once per
/// frame, and right away after a pause.
const FRAME: Duration = Duration::from_millis(16);
const MAX_EVENTS_PER_FRAME: usize = 1024;

pub(crate) fn forward_pty_events(app: AppHandle, mut events: UnboundedReceiver<PtyEvent>) {
    spawn(async move {
        let mut batch = Vec::new();
        while events.recv_many(&mut batch, MAX_EVENTS_PER_FRAME).await > 0 {
            for PtyEvent { session, kind } in join_output(batch.drain(..)) {
                let SessionInfo { id, owner } = &*session;
                let _ = match kind {
                    PtyEventKind::Data(data) => {
                        app.emit_to(owner, "pty_data", json!({ "session_id": id, "data": data }))
                    }
                    PtyEventKind::Exit(code) => app.emit_to(
                        owner,
                        "pty_exit",
                        json!({ "session_id": id, "exit_code": code }),
                    ),
                    PtyEventKind::Busy(busy) => {
                        app.emit_to(owner, "pty_busy", json!({ "session_id": id, "busy": busy }))
                    }
                };
            }
            tokio::time::sleep(FRAME).await;
        }
    });
}

/// Join neighbouring output of the same session into one event.
fn join_output(events: impl Iterator<Item = PtyEvent>) -> Vec<PtyEvent> {
    let mut joined: Vec<PtyEvent> = Vec::new();
    for event in events {
        if let (Some(last), PtyEventKind::Data(data)) = (joined.last_mut(), &event.kind) {
            if let PtyEventKind::Data(output) = &mut last.kind {
                if Arc::ptr_eq(&last.session, &event.session) {
                    output.push_str(data);
                    continue;
                }
            }
        }
        joined.push(event);
    }
    joined
}

/// All servers share one event, as their keys contain characters that event
/// names must not.
pub(crate) fn forward_lsp_events(app: AppHandle, mut events: UnboundedReceiver<LspEvent>) {
    spawn(async move {
        while let Some(event) = events.recv().await {
            let _ = app.emit_to(&*event.owner, "lsp-message", &event);
        }
    });
}

pub(crate) fn forward_agent_crashes(app: AppHandle, mut crashes: UnboundedReceiver<()>) {
    spawn(async move {
        while crashes.recv().await.is_some() {
            let _ = app.emit("agent_crashed", ());
        }
    });
}

pub(crate) fn forward_file_events(app: AppHandle, mut events: UnboundedReceiver<FileEvent>) {
    spawn(async move {
        while let Some(FileEvent { owner, change }) = events.recv().await {
            let _ = match change {
                FileChange::Tree => app.emit_to(owner, "fs-tree-changed", ()),
                FileChange::Content { path } => app.emit_to(owner, "file-content-changed", path),
                FileChange::Deleted { path } => app.emit_to(owner, "file-deleted", path),
                FileChange::Renamed { old_path, new_path } => app.emit_to(
                    owner,
                    "file-renamed",
                    RenamedFile {
                        old_path: old_path.to_string_lossy().into_owned(),
                        new_path: new_path.to_string_lossy().into_owned(),
                    },
                ),
                FileChange::Repository { cwd, change } => {
                    let kind = match change {
                        RepositoryChange::Index => "index",
                        RepositoryChange::Refs => "refs",
                        RepositoryChange::Remote => "remote",
                    };
                    app.emit("git-changed", GitChanged { cwd, kind })
                }
            };
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn output_is_joined_per_session_and_in_order() {
        let session = |id: &str| {
            Arc::new(SessionInfo {
                id: id.to_string(),
                owner: "main".to_string(),
            })
        };
        let (a, b) = (session("a"), session("b"));
        let event = |session: &Arc<SessionInfo>, kind| PtyEvent {
            session: session.clone(),
            kind,
        };
        let data = |text: &str| PtyEventKind::Data(text.to_string());
        let events = vec![
            event(&a, data("1")),
            event(&a, data("2")),
            event(&b, data("3")),
            event(&a, data("4")),
            event(&a, PtyEventKind::Exit(0)),
        ];

        let joined: Vec<(String, PtyEventKind)> = join_output(events.into_iter())
            .into_iter()
            .map(|event| (event.session.id.clone(), event.kind))
            .collect();
        let expected = [
            ("a", data("12")),
            ("b", data("3")),
            ("a", data("4")),
            ("a", PtyEventKind::Exit(0)),
        ];
        assert_eq!(joined, expected.map(|(id, kind)| (id.to_string(), kind)));
    }
}
