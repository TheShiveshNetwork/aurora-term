//! Git operations backed by the `git` binary. Every function blocks on a child
//! process, so async callers must run them on a blocking thread.

mod branches;
mod command;
mod diff;
mod history;
mod status;
mod worktree;

pub use branches::{
    checkout, create_branch, current_branch, delete_branch, list_branches, merge, rebase,
    rename_branch, rename_remote_branch, BranchInfo,
};
pub use command::{git_directories, is_repo, root};
pub use diff::{file_at_commit, staged_diff, unstaged_diff};
pub use history::{commit_files, file_log, log, ChangedFile, Commit, GitRef, LogPage};
pub use status::{status, StatusEntry};
pub use worktree::{add, clean, commit, fetch_prune, pull, push, reset, restore};
