use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use aurora_files::{FileChange, FileEvent, FileWatchers, RepositoryChange};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver};

async fn next_change(events: &mut UnboundedReceiver<FileEvent>) -> FileChange {
    tokio::time::timeout(Duration::from_secs(10), events.recv())
        .await
        .expect("no change was reported")
        .unwrap()
        .change
}

/// Let the watcher settle, so that earlier writes are not reported.
async fn settle(events: &mut UnboundedReceiver<FileEvent>) {
    tokio::time::sleep(Duration::from_millis(700)).await;
    while events.try_recv().is_ok() {}
}

#[tokio::test]
async fn open_files_are_followed() {
    let folder = tempfile::tempdir().unwrap();
    let path = |name: &str| -> PathBuf { folder.path().join(name) };
    fs::write(path("a.txt"), "1").unwrap();
    let (sender, mut events) = unbounded_channel();
    let watchers = FileWatchers::new(sender);
    watchers
        .watch_files(watchers.request_files("main"), vec![path("a.txt")])
        .unwrap();
    settle(&mut events).await;

    fs::write(path("unrelated.txt"), "1").unwrap();
    fs::write(path("a.txt"), "2").unwrap();
    let content = |name: &str| FileChange::Content { path: path(name) };
    assert_eq!(next_change(&mut events).await, content("a.txt"));
    settle(&mut events).await;

    // An atomic save: write a new file and move it over the old one.
    fs::write(path("a.tmp"), "3").unwrap();
    fs::rename(path("a.tmp"), path("a.txt")).unwrap();
    assert_eq!(next_change(&mut events).await, content("a.txt"));
    settle(&mut events).await;

    fs::rename(path("a.txt"), path("b.txt")).unwrap();
    let renamed = FileChange::Renamed {
        old_path: path("a.txt"),
        new_path: path("b.txt"),
    };
    assert_eq!(next_change(&mut events).await, renamed);
    settle(&mut events).await;

    fs::remove_file(path("b.txt")).unwrap();
    let deleted = FileChange::Deleted {
        path: path("b.txt"),
    };
    assert_eq!(next_change(&mut events).await, deleted);
}

#[tokio::test]
async fn owners_do_not_affect_each_other() {
    let folder = tempfile::tempdir().unwrap();
    let (sender, mut events) = unbounded_channel();
    let watchers = FileWatchers::new(sender);
    for owner in ["one", "two"] {
        let request = watchers.request_tree(owner);
        watchers.watch_tree(request, folder.path()).unwrap();
    }
    watchers.remove_owner("two");
    settle(&mut events).await;

    fs::write(folder.path().join("a.txt"), "1").unwrap();
    let event = tokio::time::timeout(Duration::from_secs(10), events.recv());
    assert_eq!(event.await.unwrap().unwrap().owner, "one");
    tokio::time::sleep(Duration::from_millis(700)).await;
    while let Ok(event) = events.try_recv() {
        assert_eq!(event.owner, "one");
    }
}

#[tokio::test]
async fn repository_changes_are_told_apart() {
    let folder = tempfile::tempdir().unwrap();
    let git_dir = folder.path().join(".git");
    fs::create_dir_all(git_dir.join("refs/heads")).unwrap();
    let (sender, mut events) = unbounded_channel();
    let watchers = FileWatchers::new(sender);
    watchers
        .watch_repository(
            watchers.request_repository("main", "project"),
            &git_dir,
            &git_dir,
        )
        .unwrap();
    settle(&mut events).await;

    for (file, change) in [
        ("index", RepositoryChange::Index),
        ("HEAD", RepositoryChange::Refs),
        ("refs/heads/main", RepositoryChange::Refs),
        ("FETCH_HEAD", RepositoryChange::Remote),
    ] {
        fs::write(git_dir.join("COMMIT_EDITMSG"), "ignored").unwrap();
        fs::write(git_dir.join(file), "1").unwrap();
        let expected = FileChange::Repository {
            cwd: "project".to_string(),
            change,
        };
        assert_eq!(next_change(&mut events).await, expected, "{file}");
        settle(&mut events).await;
    }
}

#[tokio::test]
async fn the_latest_request_wins_even_if_it_is_done_first() {
    let folder = tempfile::tempdir().unwrap();
    let old = folder.path().join("old");
    let new = folder.path().join("new");
    fs::create_dir(&old).unwrap();
    fs::create_dir(&new).unwrap();
    let (sender, mut events) = unbounded_channel();
    let watchers = FileWatchers::new(sender);

    let old_request = watchers.request_tree("main");
    let new_request = watchers.request_tree("main");
    watchers.watch_tree(new_request, &new).unwrap();
    watchers.watch_tree(old_request, &old).unwrap();
    let git_request = watchers.request_repository("main", "old");
    watchers.unwatch_repository("main", "old");
    fs::create_dir(old.join("refs")).unwrap();
    watchers.watch_repository(git_request, &old, &old).unwrap();
    settle(&mut events).await;

    fs::write(old.join("HEAD"), "1").unwrap();
    tokio::time::sleep(Duration::from_millis(700)).await;
    assert!(events.try_recv().is_err());
    fs::write(new.join("a.txt"), "1").unwrap();
    assert_eq!(next_change(&mut events).await, FileChange::Tree);
}

#[tokio::test]
async fn a_folder_with_a_watched_file_can_be_replaced() {
    let folder = tempfile::tempdir().unwrap();
    let source = folder.path().join("source/app");
    let target = folder.path().join("target");
    let open_file = target.join("app/sub/a.txt");
    fs::create_dir_all(&source).unwrap();
    fs::create_dir_all(target.join("app/sub")).unwrap();
    fs::write(source.join("new.txt"), "1").unwrap();
    fs::write(&open_file, "1").unwrap();
    let (sender, _events) = unbounded_channel();
    let watchers = FileWatchers::new(sender);
    watchers
        .watch_files(watchers.request_files("main"), vec![open_file.clone()])
        .unwrap();

    aurora_files::copy(&source, &target, true).unwrap();
    assert!(target.join("app/new.txt").exists());
    assert!(!open_file.exists());
    assert_eq!(fs::read_dir(&target).unwrap().count(), 1);
}
