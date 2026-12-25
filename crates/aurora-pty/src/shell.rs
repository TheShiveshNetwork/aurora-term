use std::io;
use std::path::PathBuf;

/// Shells the UI may ask for that belong to another platform. They map to the
/// default shell instead of failing to start.
#[cfg(windows)]
const FOREIGN_SHELLS: &[&str] = &["bash", "zsh"];
#[cfg(not(windows))]
const FOREIGN_SHELLS: &[&str] = &["powershell.exe", "pwsh", "bash", "zsh"];

/// The program to run for a requested shell: a path is used as given, a bare
/// name is looked up in PATH, and anything unavailable becomes the default.
pub(crate) fn resolve_shell(requested: &str) -> String {
    if requested.is_empty() || FOREIGN_SHELLS.contains(&requested) {
        return default_shell();
    }
    if requested.contains(std::path::is_separator) {
        return requested.to_string();
    }
    which::which(requested).map_or_else(
        |_| default_shell(),
        |path| path.to_string_lossy().into_owned(),
    )
}

#[cfg(windows)]
fn default_shell() -> String {
    // Prefer PowerShell 7 when it is installed.
    let shell = if which::which("pwsh").is_ok() {
        "pwsh"
    } else {
        "powershell.exe"
    };
    shell.to_string()
}

#[cfg(not(windows))]
fn default_shell() -> String {
    const FALLBACK: &str = if cfg!(target_os = "macos") {
        "/bin/zsh"
    } else {
        "/bin/bash"
    };
    std::env::var("SHELL").unwrap_or_else(|_| FALLBACK.to_string())
}

/// Where a session starts when no folder is given. `tauri dev` runs inside
/// `tauri/` or `app/`, where the repository root is the useful folder.
pub fn default_cwd() -> io::Result<PathBuf> {
    let current = std::env::current_dir()?;
    if current.ends_with("tauri") || current.ends_with("app") {
        if let Some(parent) = current.parent() {
            if parent.join("pnpm-workspace.yaml").exists() {
                return Ok(parent.to_path_buf());
            }
        }
    }
    Ok(current)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unknown_shells_fall_back_to_the_default() {
        assert_eq!(resolve_shell(""), default_shell());
        assert_eq!(resolve_shell("no-such-shell-here"), default_shell());
        assert_eq!(resolve_shell("/opt/custom/shell"), "/opt/custom/shell");
    }
}
