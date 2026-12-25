use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

const MAX_COMMANDS: usize = 2000;

/// Distinct commands from the history files of the user's shells, newest first
/// within each shell.
pub fn shell_history() -> Vec<String> {
    let contents: Vec<String> = history_files()
        .into_iter()
        .filter_map(|path| fs::read(path).ok())
        .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
        .collect();
    let mut seen = HashSet::new();
    contents
        .iter()
        .flat_map(|content| content.lines().rev())
        .filter_map(parse_command)
        .filter(|command| seen.insert(*command))
        .take(MAX_COMMANDS)
        .map(str::to_string)
        .collect()
}

fn history_files() -> Vec<PathBuf> {
    if cfg!(windows) {
        let powershell = std::env::var_os("APPDATA").map(|folder| {
            PathBuf::from(folder)
                .join("Microsoft/Windows/PowerShell/PSReadLine/ConsoleHost_history.txt")
        });
        let git_bash =
            std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join(".bash_history"));
        powershell.into_iter().chain(git_bash).collect()
    } else {
        let home = PathBuf::from(std::env::var_os("HOME").unwrap_or_default());
        [
            ".zsh_history",
            ".bash_history",
            ".local/share/fish/fish_history",
        ]
        .map(|file| home.join(file))
        .into()
    }
}

/// The command in a line of a history file, or `None` for a line of metadata.
fn parse_command(line: &str) -> Option<&str> {
    // fish indents what belongs to a command, such as its time.
    if line.starts_with("  when:") || line.starts_with("  paths:") || line.starts_with("    - ") {
        return None;
    }
    let line = line.trim();
    let command = if let Some(command) = line.strip_prefix("- cmd: ") {
        command
    } else if let Some(entry) = line.strip_prefix(": ") {
        // zsh writes ": <time>:<duration>;<command>".
        entry.split_once(';').map_or(line, |(_, command)| command)
    } else {
        line
    };
    let command = command.trim();
    (!command.is_empty() && !command.starts_with('#')).then_some(command)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn metadata_of_all_shells_is_removed() {
        assert_eq!(parse_command("git status"), Some("git status"));
        assert_eq!(parse_command(": 1700000000:0;ls -la"), Some("ls -la"));
        assert_eq!(parse_command("- cmd: cargo test"), Some("cargo test"));
        assert_eq!(parse_command("  when: 1700000000"), None);
        assert_eq!(parse_command("#1700000000"), None);
        assert_eq!(parse_command("  "), None);
    }
}
