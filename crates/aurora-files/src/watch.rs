use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use aurora_core::AppError;
use notify_debouncer_full::notify::event::{ModifyKind, RenameMode};
use notify_debouncer_full::notify::{
    self, EventKind, EventKindMask, RecommendedWatcher, RecursiveMode,
};
use notify_debouncer_full::{
    new_debouncer_opt, Config, DebounceEventResult, DebouncedEvent, Debouncer, FileIdCache,
    NoCache, RecommendedCache,
};
use tokio::sync::mpsc::UnboundedSender;

const DEBOUNCE: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileEvent {
    /// Who asked for the watch: the label of a window.
    pub owner: String,
    pub change: FileChange,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FileChange {
    /// Anything below the watched project folder changed.
    Tree,
    /// A watched file has new content.
    Content {
        path: PathBuf,
    },
    Deleted {
        path: PathBuf,
    },
    Renamed {
        old_path: PathBuf,
        new_path: PathBuf,
    },
    Repository {
        cwd: String,
        change: RepositoryChange,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RepositoryChange {
    Index,
    /// Branches, tags or what is checked out.
    Refs,
    /// Something was fetched.
    Remote,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum Target {
    Tree,
    Files,
    Repository { cwd: String },
}

/// A debouncer that watches until it is dropped.
type ActiveWatcher = Box<dyn Send>;

/// A place for a watcher. Setting one up takes a while, so it is asked for with
/// `FileWatchers::request_*` first. If another request for the same place comes
/// in meanwhile, the older one has no effect, whichever is done first.
#[derive(Debug)]
pub struct WatchRequest {
    id: u64,
    owner: String,
    target: Target,
}

struct Slot {
    latest_request: u64,
    watcher: Option<ActiveWatcher>,
}

/// The active watchers. Every owner has at most one project folder and one set
/// of files.
pub struct FileWatchers {
    events: UnboundedSender<FileEvent>,
    slots: Mutex<HashMap<(String, Target), Slot>>,
    next_id: AtomicU64,
}

impl FileWatchers {
    pub fn new(events: UnboundedSender<FileEvent>) -> Self {
        Self {
            events,
            slots: Mutex::default(),
            next_id: AtomicU64::new(0),
        }
    }

    pub fn request_tree(&self, owner: &str) -> WatchRequest {
        self.request(owner, Target::Tree)
    }

    pub fn request_files(&self, owner: &str) -> WatchRequest {
        self.request(owner, Target::Files)
    }

    pub fn request_repository(&self, owner: &str, cwd: &str) -> WatchRequest {
        let cwd = cwd.to_string();
        self.request(owner, Target::Repository { cwd })
    }

    /// Report any change below `root`, in place of the previous folder.
    pub fn watch_tree(&self, request: WatchRequest, root: &Path) -> Result<(), AppError> {
        let report = self.reporter(&request.owner);
        self.fulfil(request, || {
            // Renames are of no interest, and tracking file ids in a whole
            // project would be slow.
            let mut debouncer = debouncer(NoCache, move |_| report(FileChange::Tree))?;
            debouncer
                .watch(root, RecursiveMode::Recursive)
                .map_err(watch_error)?;
            Ok(Some(Box::new(debouncer)))
        })
    }

    /// Report changes to these files, in place of the previous ones.
    pub fn watch_files(&self, request: WatchRequest, paths: Vec<PathBuf>) -> Result<(), AppError> {
        let report = self.reporter(&request.owner);
        self.fulfil(request, || {
            // A watch on the file itself would end when an editor replaces it.
            let folders: HashSet<PathBuf> = paths
                .iter()
                .filter_map(|path| path.parent())
                .filter(|folder| folder.is_dir())
                .map(Path::to_path_buf)
                .collect();
            if folders.is_empty() {
                return Ok(None);
            }

            let mut watched: HashSet<PathBuf> = paths.into_iter().collect();
            let mut debouncer = debouncer(RecommendedCache::new(), move |events| {
                for change in file_changes(&mut watched, &events) {
                    report(change);
                }
            })?;
            for folder in &folders {
                // The files in the other folders should still be watched.
                if let Err(e) = debouncer.watch(folder, RecursiveMode::NonRecursive) {
                    tracing::warn!("Cannot watch {}: {e}", folder.display());
                }
            }
            Ok(Some(Box::new(debouncer)))
        })
    }

    /// Report changes to a repository. `git_dir` and `common_dir` only differ in
    /// a linked worktree.
    pub fn watch_repository(
        &self,
        request: WatchRequest,
        git_dir: &Path,
        common_dir: &Path,
    ) -> Result<(), AppError> {
        let Target::Repository { cwd: event_cwd } = request.target.clone() else {
            return Err(AppError::Io("Not a request for a repository".to_string()));
        };
        let report = self.reporter(&request.owner);
        self.fulfil(request, || {
            let mut debouncer = debouncer(NoCache, move |events| {
                let changes: HashSet<RepositoryChange> = events
                    .iter()
                    .flat_map(|event| &event.paths)
                    .filter_map(|path| repository_change(path))
                    .collect();
                for change in changes {
                    let cwd = event_cwd.clone();
                    report(FileChange::Repository { cwd, change });
                }
            })?;
            for folder in HashSet::from([git_dir, common_dir]) {
                debouncer
                    .watch(folder, RecursiveMode::NonRecursive)
                    .map_err(watch_error)?;
            }
            debouncer
                .watch(common_dir.join("refs"), RecursiveMode::Recursive)
                .map_err(watch_error)?;
            Ok(Some(Box::new(debouncer)))
        })
    }

    pub fn unwatch_repository(&self, owner: &str, cwd: &str) {
        let cwd = cwd.to_string();
        let key = (owner.to_string(), Target::Repository { cwd });
        let ended = self.slots().remove(&key);
        drop(ended);
    }

    /// Stop all watches of `owner`.
    pub fn remove_owner(&self, owner: &str) {
        self.slots().retain(|(name, _), _| name != owner);
    }

    fn request(&self, owner: &str, target: Target) -> WatchRequest {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let owner = owner.to_string();
        self.slots()
            .entry((owner.clone(), target.clone()))
            .and_modify(|slot| slot.latest_request = id)
            .or_insert(Slot {
                latest_request: id,
                watcher: None,
            });
        WatchRequest { id, owner, target }
    }

    /// Put the watcher that `create` returns in the place of the previous one.
    fn fulfil(
        &self,
        request: WatchRequest,
        create: impl FnOnce() -> Result<Option<ActiveWatcher>, AppError>,
    ) -> Result<(), AppError> {
        let (watcher, result) = match create() {
            Ok(watcher) => (watcher, Ok(())),
            Err(e) => (None, Err(e)),
        };
        let superseded = match self.slots().get_mut(&(request.owner, request.target)) {
            Some(slot) if slot.latest_request == request.id => {
                std::mem::replace(&mut slot.watcher, watcher)
            }
            _ => watcher,
        };
        // Not under the lock, as ending a watch can take a moment.
        drop(superseded);
        result
    }

    fn reporter(&self, owner: &str) -> impl Fn(FileChange) + Send + 'static {
        let events = self.events.clone();
        let owner = owner.to_string();
        move |change| {
            let owner = owner.clone();
            let _ = events.send(FileEvent { owner, change });
        }
    }

    fn slots(&self) -> MutexGuard<'_, HashMap<(String, Target), Slot>> {
        self.slots.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn debouncer<C: FileIdCache + Send + 'static>(
    cache: C,
    mut on_events: impl FnMut(Vec<DebouncedEvent>) + Send + 'static,
) -> Result<Debouncer<RecommendedWatcher, C>, AppError> {
    let handler = move |result: DebounceEventResult| match result {
        Ok(events) => on_events(events),
        Err(errors) => {
            for error in errors {
                tracing::warn!("File watcher: {error}");
            }
        }
    };
    // Without the events for opened files, which Linux reports: reading a file
    // because it changed would count as its next change.
    let notify_config = notify::Config::default().with_event_kinds(EventKindMask::CORE);
    let config = Config::default()
        .with_timeout(DEBOUNCE)
        .with_notify_config(notify_config);
    new_debouncer_opt(config, handler, cache).map_err(watch_error)
}

fn watch_error(error: notify::Error) -> AppError {
    AppError::Io(format!("Cannot watch for changes: {error}"))
}

fn file_changes(watched: &mut HashSet<PathBuf>, events: &[DebouncedEvent]) -> Vec<FileChange> {
    let mut changes = Vec::new();
    for event in events {
        match (event.kind, event.paths.as_slice()) {
            // Some editors save by moving the file away and writing a new one.
            // Then the old path exists again and the file counts as changed.
            (EventKind::Modify(ModifyKind::Name(RenameMode::Both)), [old_path, new_path])
                if watched.contains(old_path) && !old_path.exists() =>
            {
                watched.remove(old_path);
                watched.insert(new_path.clone());
                changes.push(FileChange::Renamed {
                    old_path: old_path.clone(),
                    new_path: new_path.clone(),
                });
            }
            (_, paths) => {
                for path in paths.iter().filter(|path| watched.contains(*path)) {
                    let path = path.clone();
                    let change = if path.exists() {
                        FileChange::Content { path }
                    } else {
                        FileChange::Deleted { path }
                    };
                    if !changes.contains(&change) {
                        changes.push(change);
                    }
                }
            }
        }
    }
    changes
}

fn repository_change(path: &Path) -> Option<RepositoryChange> {
    // Git writes to a lock file and then renames it.
    if path
        .extension()
        .is_some_and(|extension| extension == "lock")
    {
        return None;
    }
    if path.components().any(|part| part.as_os_str() == "refs") {
        return Some(RepositoryChange::Refs);
    }
    match path.file_name()?.to_str()? {
        "HEAD" | "packed-refs" => Some(RepositoryChange::Refs),
        "FETCH_HEAD" => Some(RepositoryChange::Remote),
        "index" => Some(RepositoryChange::Index),
        _ => None,
    }
}
