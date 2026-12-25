use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use aurora_core::AppError;

/// Field separator for `--format` output. A control character cannot be typed
/// into a commit subject by accident, unlike a printable delimiter.
pub(crate) const FIELD: char = '\u{1f}';

fn output<S: AsRef<std::ffi::OsStr>>(cwd: &Path, args: &[S]) -> Result<Output, AppError> {
    let mut command = Command::new("git");
    command
        .args(args)
        .current_dir(cwd)
        // There is no terminal to answer a credential prompt, so without these
        // a push to a private remote would hang its thread forever.
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null());
    aurora_process::run_in_background(&mut command);
    command
        .output()
        .map_err(|e| AppError::Io(format!("failed to run git: {e}")))
}

/// Run git and return stdout, or an error carrying git's stderr.
pub(crate) fn exec<S: AsRef<std::ffi::OsStr>>(cwd: &Path, args: &[S]) -> Result<String, AppError> {
    let output = output(cwd, args)?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Io(format!("git failed: {}", stderr.trim())));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Run git where a failure means "nothing to show": a folder that is not a
/// repository, or a repository without commits.
pub(crate) fn exec_or_empty<S: AsRef<std::ffi::OsStr>>(
    cwd: &Path,
    args: &[S],
) -> Result<String, AppError> {
    let output = output(cwd, args)?;
    if output.status.success() {
        return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    if stderr.contains("fatal:") {
        return Ok(String::new());
    }
    Err(AppError::Io(format!("git failed: {}", stderr.trim())))
}

/// Run git and return stdout whatever the exit code. `diff --no-index` exits
/// with 1 whenever the files differ, which is its normal case.
pub(crate) fn exec_ignoring_status(cwd: &Path, args: &[&str]) -> Result<String, AppError> {
    Ok(String::from_utf8_lossy(&output(cwd, args)?.stdout).into_owned())
}

pub fn is_repo(cwd: &Path) -> bool {
    output(cwd, &["rev-parse", "--git-dir"]).is_ok_and(|output| output.status.success())
}

/// The folder with the state of this checkout and the one with the branches.
/// They only differ in a linked worktree.
pub fn git_directories(cwd: &Path) -> Result<(PathBuf, PathBuf), AppError> {
    let directory = |option| {
        let path = exec(cwd, &["rev-parse", option])?;
        Ok::<_, AppError>(cwd.join(path.trim_end_matches(['\r', '\n'])))
    };
    Ok((directory("--git-dir")?, directory("--git-common-dir")?))
}

/// The root of the checkout, which the paths in the status are relative to.
/// `cwd` can be a folder inside of it.
pub fn root(cwd: &Path) -> Result<PathBuf, AppError> {
    let root = exec(cwd, &["rev-parse", "--show-toplevel"])?;
    Ok(PathBuf::from(root.trim_end_matches(['\r', '\n'])))
}

pub(crate) fn ref_exists(cwd: &Path, name: &str) -> bool {
    !name.starts_with('-')
        && output(cwd, &["rev-parse", "--verify", "--quiet", name])
            .is_ok_and(|output| output.status.success())
}

/// Reject a revision, branch or remote that git would parse as an option.
/// `--output=<file>` or `--upload-pack=<cmd>` in such a position would write
/// files or run commands.
pub(crate) fn require_name(value: &str) -> Result<&str, AppError> {
    let value = value.trim();
    if value.is_empty() || value.starts_with('-') {
        return Err(AppError::Io(format!("invalid git reference: '{value}'")));
    }
    Ok(value)
}

/// `args` followed by paths, which are taken literally: a file named like an
/// option is no option, and `[id].ts` does not match `i.ts` as well. Git hands
/// this on to hooks, so it must not be used for commits, merges or pushes.
pub(crate) fn with_paths<'a>(args: &[&'a str], paths: &'a [impl AsRef<str>]) -> Vec<&'a str> {
    ["--literal-pathspecs"]
        .into_iter()
        .chain(args.iter().copied())
        .chain(["--"])
        .chain(paths.iter().map(AsRef::as_ref))
        .collect()
}
