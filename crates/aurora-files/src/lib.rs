//! The files of a project: listing, reading, changing, searching and watching
//! them.

mod content;
mod listing;
mod operations;
mod search;
mod watch;

pub use content::{read_base64, read_text, write_text};
pub use listing::{find_by_name, list_directory, FileNode};
pub use operations::{copy, create, delete, move_to, rename};
pub use search::{search_contents, SearchOptions};
pub use watch::{FileChange, FileEvent, FileWatchers, RepositoryChange, WatchRequest};
