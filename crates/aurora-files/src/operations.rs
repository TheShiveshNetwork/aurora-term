use std::ffi::OsStr;
use std::fs::{self, OpenOptions};
use std::path::{Component, Path, PathBuf};

use aurora_core::AppError;

pub fn create(parent: &Path, name: &str, is_dir: bool) -> Result<PathBuf, AppError> {
    let path = parent.join(require_name(name)?);
    let result = if is_dir {
        fs::create_dir(&path)
    } else {
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map(drop)
    };
    result.map_err(|e| AppError::Io(format!("Cannot create {name}: {e}")))?;
    Ok(path)
}

pub fn delete(path: &Path) -> Result<(), AppError> {
    let result = if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };
    result.map_err(|e| AppError::Io(format!("Cannot delete {}: {e}", path.display())))
}

/// Give `path` another name in the same folder.
pub fn rename(path: &Path, new_name: &str) -> Result<PathBuf, AppError> {
    let destination = path.with_file_name(require_name(new_name)?);
    relocate(path, &destination)?;
    Ok(destination)
}

/// Move `path` into the folder `target`. With `replace`, it takes the place of
/// what has the same name there.
pub fn move_to(path: &Path, target: &Path, replace: bool) -> Result<PathBuf, AppError> {
    let destination = target.join(file_name(path)?);
    if replace && fs::symlink_metadata(&destination).is_ok() {
        replace_with(path, &destination, |new| relocate(path, new))?;
    } else {
        relocate(path, &destination)?;
    }
    Ok(destination)
}

/// Copy a file or folder into the folder `target`. `replace` is as in `move_to`.
pub fn copy(source: &Path, target: &Path, replace: bool) -> Result<PathBuf, AppError> {
    // Otherwise the copy would contain itself without end.
    if source.is_dir() && fs::canonicalize(target)?.starts_with(fs::canonicalize(source)?) {
        return Err(AppError::Io("Cannot copy a folder into itself".to_string()));
    }
    let destination = target.join(file_name(source)?);
    if replace && fs::symlink_metadata(&destination).is_ok() {
        replace_with(source, &destination, |new| copy_as(source, new))?;
    } else {
        copy_as(source, &destination)?;
    }
    Ok(destination)
}

/// Let `create` make the new version next to `destination` and then swap it in,
/// so a failure leaves the old version alone. Setting the old one aside instead
/// would fail on Windows while a file below it is being watched.
fn replace_with(
    source: &Path,
    destination: &Path,
    create: impl FnOnce(&Path) -> Result<(), AppError>,
) -> Result<(), AppError> {
    if fs::canonicalize(source)?.starts_with(fs::canonicalize(destination)?) {
        return Err(AppError::Io(format!(
            "Cannot replace {} with something inside it",
            destination.display()
        )));
    }
    let new = free_name_beside(destination)?;
    if let Err(e) = create(&new) {
        if fs::symlink_metadata(&new).is_ok() {
            if let Err(e) = delete(&new) {
                tracing::warn!("An incomplete copy is left behind: {e}");
            }
        }
        return Err(e);
    }
    delete(destination)
        .and_then(|()| Ok(fs::rename(&new, destination)?))
        .map_err(|e| AppError::Io(format!("{e}. The new version is at {}", new.display())))
}

fn free_name_beside(path: &Path) -> Result<PathBuf, AppError> {
    let name = file_name(path)?.to_string_lossy();
    (1..100)
        .map(|number| path.with_file_name(format!("{name}.aurora-new-{number}")))
        .find(|candidate| require_free(candidate).is_ok())
        .ok_or_else(|| AppError::Io(format!("Cannot replace {}", path.display())))
}

fn copy_as(source: &Path, destination: &Path) -> Result<(), AppError> {
    require_free(destination)?;
    if source.is_dir() {
        copy_folder(source, destination)
    } else {
        fs::copy(source, destination)?;
        Ok(())
    }
}

fn copy_folder(source: &Path, destination: &Path) -> Result<(), AppError> {
    fs::create_dir(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let path = entry.path();
        let target = destination.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&path, &target)?;
        } else if path.is_file() {
            fs::copy(&path, &target)?;
        } else {
            // Following a link to a folder could loop, and it may be broken.
            tracing::warn!("Not copied, as it is a link: {}", path.display());
        }
    }
    Ok(())
}

fn relocate(path: &Path, destination: &Path) -> Result<(), AppError> {
    if !is_change_of_case(path, destination) {
        require_free(destination)?;
    }
    fs::rename(path, destination)
        .map_err(|e| AppError::Io(format!("Cannot move {}: {e}", path.display())))
}

/// On a file system that ignores case, a file with only the case of its name
/// changed finds itself at the destination.
fn is_change_of_case(path: &Path, destination: &Path) -> bool {
    let lowercase_name = |path: &Path| Some(path.file_name()?.to_str()?.to_lowercase());
    path.parent() == destination.parent()
        && lowercase_name(path) == lowercase_name(destination)
        // A link and its target also resolve to the same file.
        && !path.is_symlink()
        && !destination.is_symlink()
        && matches!(
            (fs::canonicalize(path), fs::canonicalize(destination)),
            (Ok(from), Ok(to)) if from == to
        )
}

fn require_free(path: &Path) -> Result<(), AppError> {
    if fs::symlink_metadata(path).is_ok() {
        return Err(AppError::Io(format!("{} already exists", path.display())));
    }
    Ok(())
}

/// Accept a plain name only, so the result stays in the folder it is joined to.
fn require_name(name: &str) -> Result<&str, AppError> {
    let mut components = Path::new(name).components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(component)), None) if component == name => Ok(name),
        _ => Err(AppError::Io(format!("Invalid file name: {name}"))),
    }
}

fn file_name(path: &Path) -> Result<&OsStr, AppError> {
    path.file_name()
        .ok_or_else(|| AppError::Io(format!("Invalid path: {}", path.display())))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_leave_their_folder() {
        let root = tempfile::tempdir().unwrap();
        let folder = root.path().join("folder");
        fs::create_dir(&folder).unwrap();
        let absolute = root.path().join("x").to_string_lossy().into_owned();
        for name in ["", ".", "..", "../x", "a/b", "a/", absolute.as_str()] {
            assert!(create(&folder, name, false).is_err(), "{name}");
            assert!(rename(&folder, name).is_err(), "{name}");
        }
        assert!(create(&folder, "a.txt", false).is_ok());
        assert!(create(&folder, "a.txt", false).is_err(), "already exists");
    }

    #[test]
    fn a_folder_is_copied_but_never_into_itself() {
        let root = tempfile::tempdir().unwrap();
        let source = root.path().join("source");
        let target = root.path().join("target");
        fs::create_dir_all(source.join("inner")).unwrap();
        fs::create_dir(&target).unwrap();
        fs::write(source.join("inner/a.txt"), "hi").unwrap();

        assert!(copy(&source, &source.join("inner"), false).is_err());
        assert!(!source.join("inner/source").exists());

        let copied = copy(&source, &target, false).unwrap();
        assert_eq!(fs::read(copied.join("inner/a.txt")).unwrap(), b"hi");
        assert!(copy(&source, &target, false).is_err(), "already exists");
    }

    #[test]
    fn replacing_keeps_the_old_version_unless_it_works() {
        let root = tempfile::tempdir().unwrap();
        let folder = root.path().join("folder");
        fs::create_dir(&folder).unwrap();
        let file = root.path().join("a.txt");
        let old = folder.join("a.txt");
        fs::write(&file, "new").unwrap();
        fs::write(&old, "old").unwrap();

        assert!(copy(&old, &folder, true).is_err(), "onto itself");
        assert!(copy(&root.path().join("missing/a.txt"), &folder, true).is_err());
        assert_eq!(fs::read(&old).unwrap(), b"old");

        assert_eq!(move_to(&file, &folder, true).unwrap(), old);
        assert_eq!(fs::read(&old).unwrap(), b"new");
        assert!(!file.exists());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
    }

    #[test]
    fn a_folder_is_not_replaced_by_its_own_content() {
        let root = tempfile::tempdir().unwrap();
        let inner = root.path().join("a/a");
        fs::create_dir_all(&inner).unwrap();
        assert!(move_to(&inner, root.path(), true).is_err());
        assert!(inner.exists());

        fs::create_dir_all(root.path().join("a/b/a")).unwrap();
        assert!(copy(&root.path().join("a"), &root.path().join("a/b"), true).is_err());
        assert!(root.path().join("a/b/a").exists());
    }

    #[test]
    fn renaming_never_overwrites_but_can_change_the_case() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("readme.md");
        fs::write(&path, "1").unwrap();
        fs::write(root.path().join("other.md"), "2").unwrap();

        assert!(rename(&path, "other.md").is_err());
        let renamed = rename(&path, "README.md").unwrap();
        assert_eq!(fs::read(renamed).unwrap(), b"1");
    }

    #[test]
    fn a_link_never_replaces_its_target() {
        let root = tempfile::tempdir().unwrap();
        let target = root.path().join("real.txt");
        let link = root.path().join("link.txt");
        fs::write(&target, "1").unwrap();
        #[cfg(unix)]
        let linked = std::os::unix::fs::symlink(&target, &link);
        #[cfg(windows)]
        let linked = std::os::windows::fs::symlink_file(&target, &link);
        if linked.is_err() {
            return; // Windows only allows links in developer mode.
        }
        assert!(rename(&link, "real.txt").is_err());
        assert!(rename(&target, "link.txt").is_err());
        assert_eq!(fs::read(&target).unwrap(), b"1");
    }
}
