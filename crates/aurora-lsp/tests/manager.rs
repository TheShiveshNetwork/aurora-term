//! Runs the manager against small Node programs that act as language servers.

use std::time::Duration;

use aurora_core::lsp::ServerCommand;
use aurora_lsp::{LspEvent, LspEventKind, LspManager};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver};

const ECHO: &str = "process.stdin.pipe(process.stdout)";
const CRASH: &str = "process.exit(1)";

fn server(script: &str) -> ServerCommand {
    ServerCommand {
        program: "node".into(),
        args: vec!["-e".to_string(), script.to_string()],
        environment: Vec::new(),
    }
}

async fn next_event(events: &mut UnboundedReceiver<LspEvent>) -> LspEvent {
    tokio::time::timeout(Duration::from_secs(20), events.recv())
        .await
        .expect("no event arrived in time")
        .unwrap()
}

#[tokio::test]
async fn files_of_a_project_share_one_server() {
    let root = tempfile::tempdir().unwrap();
    let (sender, mut events) = unbounded_channel();
    let manager = LspManager::new(sender);

    let key = manager
        .start("main", "json", root.path(), &server(ECHO))
        .unwrap();
    manager.send(&key, "{\"id\":1}").await.unwrap();
    let message = "{\"id\":1}".to_string();
    assert_eq!(
        next_event(&mut events).await.kind,
        LspEventKind::Message { message }
    );

    // A second start would crash if it launched another process.
    let same_key = manager
        .start("main", "json", root.path(), &server(CRASH))
        .unwrap();
    assert_eq!(key, same_key);
    manager.send(&key, "{\"id\":2}").await.unwrap();
    let message = "{\"id\":2}".to_string();
    assert_eq!(
        next_event(&mut events).await.kind,
        LspEventKind::Message { message }
    );

    manager.stop_owned_by("main");
    assert!(manager.send(&key, "{}").await.is_err());
    assert!(events.try_recv().is_err(), "a requested stop is no crash");
}

#[tokio::test]
async fn a_server_that_keeps_crashing_is_given_up() {
    let root = tempfile::tempdir().unwrap();
    let (sender, mut events) = unbounded_channel();
    let manager = LspManager::new(sender);

    for _ in 0..3 {
        manager
            .start("main", "json", root.path(), &server(CRASH))
            .unwrap();
        assert_eq!(next_event(&mut events).await.kind, LspEventKind::Crashed);
    }
    assert!(manager
        .start("main", "json", root.path(), &server(ECHO))
        .is_err());
}

#[tokio::test]
async fn heavy_servers_are_limited() {
    let root = tempfile::tempdir().unwrap();
    let (sender, mut events) = unbounded_channel();
    let manager = LspManager::new(sender);

    let first = manager
        .start("main", "rust", root.path(), &server(ECHO))
        .unwrap();
    for language_id in ["go", "c", "java"] {
        manager
            .start("main", language_id, root.path(), &server(ECHO))
            .unwrap();
    }
    let event = next_event(&mut events).await;
    assert_eq!(event.server_key, first);
    assert_eq!(event.kind, LspEventKind::Evicted);
    manager.stop_all().await;
}

#[tokio::test]
async fn owners_have_their_own_servers() {
    let root = tempfile::tempdir().unwrap();
    let (sender, mut events) = unbounded_channel();
    let manager = LspManager::new(sender);

    let first = manager
        .start("one", "json", root.path(), &server(ECHO))
        .unwrap();
    let second = manager
        .start("two", "json", root.path(), &server(ECHO))
        .unwrap();
    manager.stop_owned_by("one");
    assert!(manager.send(&first, "{}").await.is_err());
    manager.send(&second, "{}").await.unwrap();
    assert_eq!(&*next_event(&mut events).await.owner, "two");
    manager.stop_all().await;
}
