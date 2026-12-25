use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

/// Names of the programs on the PATH, in lower case and sorted.
pub fn available_commands() -> Vec<String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let names: BTreeSet<String> = std::env::split_paths(&path)
        .filter_map(|folder| fs::read_dir(folder).ok())
        .flat_map(|entries| entries.flatten())
        .filter_map(|entry| command_name(&entry.path()))
        .collect();
    names.into_iter().collect()
}

#[cfg(windows)]
fn command_name(path: &Path) -> Option<String> {
    const EXTENSIONS: &[&str] = &["com", "exe", "bat", "cmd", "ps1"];
    let extension = path.extension()?.to_str()?;
    EXTENSIONS
        .iter()
        .any(|known| extension.eq_ignore_ascii_case(known))
        .then(|| path.file_stem())?
        .map(|name| name.to_string_lossy().to_lowercase())
}

#[cfg(unix)]
fn command_name(path: &Path) -> Option<String> {
    use std::os::unix::fs::PermissionsExt;
    let metadata = fs::metadata(path).ok()?;
    (metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
        .then(|| path.file_name())?
        .map(|name| name.to_string_lossy().to_lowercase())
}
