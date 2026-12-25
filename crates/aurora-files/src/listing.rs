use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use aurora_core::AppError;
use ignore::WalkBuilder;
use serde::Serialize;

const MAX_NAME_RESULTS: usize = 50;

#[derive(Debug, Clone, Serialize)]
pub struct FileNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub is_gitignored: bool,
}

/// The entries of a folder: folders first, hidden ones after visible ones.
pub fn list_directory(directory: &Path) -> Result<Vec<FileNode>, AppError> {
    let tracked: HashSet<PathBuf> = WalkBuilder::new(directory)
        .max_depth(Some(1))
        .hidden(false)
        .ignore(false)
        .require_git(false)
        .build()
        .flatten()
        .map(ignore::DirEntry::into_path)
        .collect();

    let mut nodes = Vec::new();
    for entry in fs::read_dir(directory)? {
        let path = entry?.path();
        nodes.push(file_node(&path, !tracked.contains(&path)));
    }
    nodes.sort_by_cached_key(sort_key);
    Ok(nodes)
}

/// Files and folders below `root` whose relative path contains `query`,
/// ignoring case.
pub fn find_by_name(root: &Path, query: &str) -> Vec<FileNode> {
    let query = query.to_lowercase().replace('\\', "/");
    let mut nodes: Vec<FileNode> = WalkBuilder::new(root)
        .min_depth(Some(1))
        .build()
        .flatten()
        .filter(|entry| {
            relative_path(root, entry.path())
                .to_lowercase()
                .contains(&query)
        })
        .take(MAX_NAME_RESULTS)
        .map(|entry| file_node(entry.path(), false))
        .collect();
    nodes.sort_by_cached_key(sort_key);
    nodes
}

/// The path of `path` below `root`, with forward slashes on every platform.
pub(crate) fn relative_path(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn file_node(path: &Path, is_gitignored: bool) -> FileNode {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    FileNode {
        is_hidden: name.starts_with('.'),
        name,
        path: path.to_string_lossy().into_owned(),
        is_dir: path.is_dir(),
        is_gitignored,
    }
}

fn sort_key(node: &FileNode) -> (bool, bool, String) {
    (!node.is_dir, node.is_hidden, node.name.to_lowercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn listings_are_sorted_and_respect_parent_gitignores() {
        let root = tempfile::tempdir().unwrap();
        let folder = root.path().join("src");
        fs::create_dir_all(folder.join("zeta")).unwrap();
        fs::write(root.path().join(".gitignore"), "*.log\n").unwrap();
        for name in ["b.ts", "A.ts", ".env", "debug.log"] {
            fs::write(folder.join(name), "").unwrap();
        }

        let nodes = list_directory(&folder).unwrap();
        let names: Vec<&str> = nodes.iter().map(|node| node.name.as_str()).collect();
        assert_eq!(names, ["zeta", "A.ts", "b.ts", "debug.log", ".env"]);
        let ignored: Vec<&str> = nodes
            .iter()
            .filter(|node| node.is_gitignored)
            .map(|node| node.name.as_str())
            .collect();
        assert_eq!(ignored, ["debug.log"]);
    }

    #[test]
    fn names_are_found_by_relative_path() {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir_all(root.path().join("src/ui")).unwrap();
        fs::write(root.path().join("src/ui/Button.tsx"), "").unwrap();

        let nodes = find_by_name(root.path(), "UI/but");
        assert_eq!(nodes.len(), 1);
        assert_eq!(nodes[0].name, "Button.tsx");
    }
}
