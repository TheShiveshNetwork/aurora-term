use std::path::Path;

use aurora_core::AppError;
use serde::Serialize;

use crate::branches::current_branch;
use crate::command::{exec_or_empty, ref_exists, require_name, with_paths, FIELD};

const COMMIT_FORMAT: &str = "--format=%H%x1f%P%x1f%an%x1f%ai%x1f%s";
const REF_FORMAT: &str = "--format=%(refname:short)%1f%(objectname)";
const TRACKED_REMOTE: &str = "origin/main";
const DEFAULT_PAGE_SIZE: usize = 500;
const FILE_LOG_LIMIT: &str = "--max-count=50";

#[derive(Debug, Serialize)]
pub struct Commit {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub date: String,
    pub message: String,
}

#[derive(Debug, Serialize)]
pub struct GitRef {
    pub name: String,
    pub commit_hash: String,
}

#[derive(Debug, Serialize)]
pub struct LogPage {
    pub commits: Vec<Commit>,
    pub branches: Vec<GitRef>,
    pub tags: Vec<GitRef>,
    pub current_branch: Option<String>,
    pub has_more: bool,
}

#[derive(Debug, Serialize)]
pub struct ChangedFile {
    pub status: String,
    pub file_path: String,
}

/// One page of history. Refs are only filled in for the first page.
pub fn log(
    cwd: &Path,
    max_count: Option<u32>,
    skip: u32,
    branches: &[String],
) -> Result<LogPage, AppError> {
    let page_size = max_count.map_or(DEFAULT_PAGE_SIZE, |count| count as usize);
    // One extra commit tells us whether another page exists.
    let max_count = format!("--max-count={}", page_size.saturating_add(1));
    let skip_arg = format!("--skip={skip}");

    // The UI persists its branch selection, so names can be stale. One unknown
    // ref would fail the whole command and blank the graph.
    let mut args = vec!["log", COMMIT_FORMAT, &max_count, &skip_arg];
    let selection_start = args.len();
    args.extend(
        branches
            .iter()
            .map(String::as_str)
            .filter(|name| ref_exists(cwd, name)),
    );
    if args.len() == selection_start {
        args.push("--all");
    }
    args.push("--");

    let mut commits = parse_commits(&exec_or_empty(cwd, &args)?);
    let has_more = commits.len() > page_size;
    commits.truncate(page_size);

    let mut page = LogPage {
        commits,
        branches: Vec::new(),
        tags: Vec::new(),
        current_branch: None,
        has_more,
    };
    if skip == 0 {
        page.branches = parse_refs(&exec_or_empty(cwd, &["branch", REF_FORMAT])?);
        page.tags = parse_refs(&exec_or_empty(cwd, &["tag", REF_FORMAT])?);
        page.current_branch = current_branch(cwd);

        let remote_head = exec_or_empty(cwd, &["rev-parse", "--verify", TRACKED_REMOTE])?;
        if !remote_head.trim().is_empty() {
            page.branches.push(GitRef {
                name: TRACKED_REMOTE.to_string(),
                commit_hash: remote_head.trim().to_string(),
            });
        }
    }
    Ok(page)
}

pub fn file_log(cwd: &Path, path: &str) -> Result<LogPage, AppError> {
    let commits = exec_or_empty(
        cwd,
        &with_paths(&["log", "--all", COMMIT_FORMAT, FILE_LOG_LIMIT], &[path]),
    )?;
    Ok(LogPage {
        commits: parse_commits(&commits),
        branches: parse_refs(&exec_or_empty(cwd, &["branch", REF_FORMAT])?),
        tags: Vec::new(),
        current_branch: current_branch(cwd),
        has_more: false,
    })
}

pub fn commit_files(cwd: &Path, commit: &str) -> Result<Vec<ChangedFile>, AppError> {
    let output = exec_or_empty(
        cwd,
        &[
            "diff-tree",
            "--root",
            "--no-commit-id",
            "-r",
            "-z",
            "--name-status",
            require_name(commit)?,
        ],
    )?;
    // Renames are not detected without -M, so every record is one status field
    // followed by one path field.
    let mut fields = output.split('\0');
    let mut files = Vec::new();
    while let (Some(status), Some(path)) = (fields.next(), fields.next()) {
        files.push(ChangedFile {
            status: status.to_string(),
            file_path: path.to_string(),
        });
    }
    Ok(files)
}

fn parse_commits(output: &str) -> Vec<Commit> {
    output
        .lines()
        .filter_map(|line| {
            let mut fields = line.splitn(5, FIELD);
            Some(Commit {
                hash: fields.next()?.to_string(),
                parents: fields
                    .next()?
                    .split_whitespace()
                    .map(str::to_string)
                    .collect(),
                author: fields.next()?.to_string(),
                date: fields.next()?.to_string(),
                message: fields.next()?.to_string(),
            })
        })
        .collect()
}

fn parse_refs(output: &str) -> Vec<GitRef> {
    output
        .lines()
        .filter_map(|line| {
            let (name, commit_hash) = line.split_once(FIELD)?;
            Some(GitRef {
                name: name.to_string(),
                commit_hash: commit_hash.to_string(),
            })
        })
        .collect()
}
