use std::path::Path;

use aurora_core::AppError;
use serde::Serialize;

use crate::command::{exec, exec_or_empty, ref_exists, require_name, FIELD};

const BRANCH_FORMAT: &str =
    "--format=%(refname)%1f%(refname:short)%1f%(symref)%1f%(objectname)%1f%(upstream:short)";

#[derive(Debug, Serialize)]
pub struct BranchInfo {
    pub name: String,
    pub current: bool,
    /// Whether this is a remote-tracking branch such as `origin/main`.
    pub is_remote: bool,
    /// The upstream of a local branch.
    pub remote: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub commit_hash: String,
}

/// The checked-out branch, or `None` for a detached HEAD or a non-repository.
pub fn current_branch(cwd: &Path) -> Option<String> {
    let name = exec(cwd, &["symbolic-ref", "--short", "-q", "HEAD"]).ok()?;
    Some(name.trim().to_string()).filter(|name| !name.is_empty())
}

/// Local and remote-tracking branches. Local ones have ahead/behind counts
/// against their upstream, or against the repository's main branch without one.
pub fn list_branches(cwd: &Path) -> Result<Vec<BranchInfo>, AppError> {
    let args = ["for-each-ref", BRANCH_FORMAT, "refs/heads", "refs/remotes"];
    let mut branches = parse_branches(&exec_or_empty(cwd, &args)?, current_branch(cwd));

    let fallback = ["origin/main", "origin/master", "main", "master"]
        .into_iter()
        .find(|name| ref_exists(cwd, name));
    for branch in branches.iter_mut().filter(|branch| !branch.is_remote) {
        if let Some(base) = branch.remote.as_deref().or(fallback) {
            (branch.ahead, branch.behind) = divergence(cwd, base, &branch.name);
        }
    }
    Ok(branches)
}

/// Check out a branch. For a remote-tracking one that is the local branch of the
/// same name, which is created when it does not exist yet.
pub fn checkout(cwd: &Path, name: &str) -> Result<(), AppError> {
    let name = require_name(name)?;
    let is_remote = !ref_exists(cwd, &format!("refs/heads/{name}"))
        && ref_exists(cwd, &format!("refs/remotes/{name}"));
    // The `--` keeps git from taking the name for a file to restore.
    if !is_remote {
        return exec(cwd, &["checkout", name, "--"]).map(drop);
    }
    let (_, local) = split_remote(cwd, name)?;
    if ref_exists(cwd, &format!("refs/heads/{local}")) {
        exec(cwd, &["checkout", &local, "--"]).map(drop)
    } else {
        exec(cwd, &["checkout", "-b", &local, "--track", name]).map(drop)
    }
}

pub fn create_branch(cwd: &Path, name: &str, start_point: Option<&str>) -> Result<(), AppError> {
    let mut args = vec!["branch", require_name(name)?];
    if let Some(start_point) = start_point {
        args.push(require_name(start_point)?);
    }
    exec(cwd, &args).map(drop)
}

pub fn delete_branch(cwd: &Path, name: &str, force: bool) -> Result<(), AppError> {
    let flag = if force { "-D" } else { "-d" };
    exec(cwd, &["branch", flag, require_name(name)?]).map(drop)
}

/// Rename a local branch.
pub fn rename_branch(cwd: &Path, name: &str, new_name: &str) -> Result<(), AppError> {
    let args = ["branch", "-m", require_name(name)?, require_name(new_name)?];
    exec(cwd, &args).map(drop)
}

/// Rename the branch that the remote-tracking branch `name` follows, for example
/// `origin/feature`, on the remote itself.
pub fn rename_remote_branch(cwd: &Path, name: &str, new_name: &str) -> Result<(), AppError> {
    let (remote, branch) = split_remote(cwd, name)?;
    let create = format!("refs/remotes/{name}:refs/heads/{}", require_name(new_name)?);
    let delete = format!(":refs/heads/{branch}");
    // Atomic, so the commits are never left without a branch.
    let args = ["push", "--atomic", require_name(&remote)?, &create, &delete];
    exec(cwd, &args).map(drop)
}

/// Merge `branch` into the checked-out branch.
pub fn merge(cwd: &Path, branch: &str) -> Result<(), AppError> {
    exec(cwd, &["merge", require_name(branch)?]).map(drop)
}

/// Rebase the checked-out branch onto `upstream`.
pub fn rebase(cwd: &Path, upstream: &str) -> Result<(), AppError> {
    exec(cwd, &["rebase", require_name(upstream)?]).map(drop)
}

/// Split `origin/feature` into the remote and the branch on it.
fn split_remote(cwd: &Path, name: &str) -> Result<(String, String), AppError> {
    exec(cwd, &["remote"])?
        .lines()
        .filter_map(|remote| Some((remote, name.strip_prefix(remote)?.strip_prefix('/')?)))
        // The name of a remote can contain slashes too.
        .max_by_key(|(remote, _)| remote.len())
        .map(|(remote, branch)| (remote.to_string(), branch.to_string()))
        .ok_or_else(|| AppError::Io(format!("'{name}' is not a remote branch")))
}

fn parse_branches(output: &str, current: Option<String>) -> Vec<BranchInfo> {
    let mut branches: Vec<BranchInfo> = output
        .lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split(FIELD).collect();
            let [refname, name, symref, commit_hash, upstream] = fields[..] else {
                return None;
            };
            // `origin/HEAD` only points at another branch of the list.
            if !symref.is_empty() {
                return None;
            }
            let is_remote = refname.starts_with("refs/remotes/");
            Some(BranchInfo {
                name: name.to_string(),
                current: !is_remote && current.as_deref() == Some(name),
                is_remote,
                remote: (!upstream.is_empty()).then(|| upstream.to_string()),
                ahead: 0,
                behind: 0,
                commit_hash: commit_hash.to_string(),
            })
        })
        .collect();

    // Git does not list a branch that has no commits yet.
    if !branches.iter().any(|branch| branch.current) {
        branches.extend(current.map(|name| BranchInfo {
            name,
            current: true,
            is_remote: false,
            remote: None,
            ahead: 0,
            behind: 0,
            commit_hash: String::new(),
        }));
    }
    branches
}

fn divergence(cwd: &Path, base: &str, branch: &str) -> (u32, u32) {
    let range = format!("{base}...{branch}");
    let output =
        exec_or_empty(cwd, &["rev-list", "--count", "--left-right", &range]).unwrap_or_default();
    let mut counts = output
        .split_whitespace()
        .map(|count| count.parse().unwrap_or(0));
    let behind = counts.next().unwrap_or(0);
    let ahead = counts.next().unwrap_or(0);
    (ahead, behind)
}
