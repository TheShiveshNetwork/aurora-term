use std::fs::{self, File};
use std::io;
use std::path::{Component, Path};

use aurora_core::AppError;
use flate2::read::GzDecoder;

/// Extract `archive` into `target`. `name` tells its format by its extension.
pub(crate) async fn extract(name: &str, archive: &Path, target: &Path) -> Result<(), AppError> {
    let name = name.to_ascii_lowercase();
    let archive = archive.to_path_buf();
    let target = target.to_path_buf();
    tokio::task::spawn_blocking(move || {
        if name.ends_with(".tar.gz") {
            extract_tar_gz(&archive, &target)
        } else if name.ends_with(".zip") {
            extract_zip(&archive, &target)
        } else {
            Err(AppError::Lsp(format!("Unsupported archive type: {name}")))
        }
    })
    .await
    .map_err(|e| AppError::Lsp(format!("Extraction failed: {e}")))?
}

/// Whether joining `path` to a folder is certain to stay inside that folder.
pub(crate) fn is_contained(path: &Path) -> bool {
    path.components()
        .all(|component| matches!(component, Component::Normal(_) | Component::CurDir))
}

/// Links are skipped: no server needs them, creating them on Windows takes extra
/// rights, and one that points outside `target` would redirect later entries.
fn extract_tar_gz(archive: &Path, target: &Path) -> Result<(), AppError> {
    let mut archive = tar::Archive::new(GzDecoder::new(File::open(archive)?));
    for entry in archive.entries()? {
        let mut entry = entry?;
        let path = entry.path()?.into_owned();
        if !is_contained(&path) {
            return Err(AppError::Lsp(format!(
                "The archive contains an unsafe path: {}",
                path.display()
            )));
        }
        let destination = target.join(path);
        let kind = entry.header().entry_type();
        if kind.is_dir() {
            fs::create_dir_all(destination)?;
        } else if kind.is_file() {
            if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent)?;
            }
            io::copy(&mut entry, &mut File::create(&destination)?)?;
            if entry.header().mode()? & 0o111 != 0 {
                make_executable(&destination)?;
            }
        }
    }
    Ok(())
}

fn extract_zip(archive: &Path, target: &Path) -> Result<(), AppError> {
    zip::ZipArchive::new(File::open(archive)?)
        .and_then(|mut archive| archive.extract(target))
        .map_err(|e| AppError::Lsp(format!("Failed to extract the archive: {e}")))
}

#[cfg(unix)]
pub(crate) fn make_executable(path: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o755))
}

#[cfg(not(unix))]
pub(crate) fn make_executable(_path: &Path) -> io::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use flate2::write::GzEncoder;
    use flate2::Compression;

    use super::*;

    fn write_tar_gz(file: &Path, entry_path: &str) {
        let mut header = tar::Header::new_gnu();
        // `set_path` refuses the unsafe paths that a hostile archive contains.
        header.as_old_mut().name[..entry_path.len()].copy_from_slice(entry_path.as_bytes());
        header.set_size(2);
        header.set_mode(0o644);
        header.set_cksum();
        let encoder = GzEncoder::new(File::create(file).unwrap(), Compression::fast());
        let mut builder = tar::Builder::new(encoder);
        builder.append(&header, "hi".as_bytes()).unwrap();
        builder.into_inner().unwrap().finish().unwrap();
    }

    #[tokio::test]
    async fn tar_entries_cannot_leave_the_target() {
        let folder = tempfile::tempdir().unwrap();
        let archive = folder.path().join("archive");
        let target = folder.path().join("target");

        write_tar_gz(&archive, "./bin/server");
        extract("a.tar.gz", &archive, &target).await.unwrap();
        assert_eq!(fs::read(target.join("bin/server")).unwrap(), b"hi");

        write_tar_gz(&archive, "../escaped");
        assert!(extract("a.tar.gz", &archive, &target).await.is_err());
        assert!(!folder.path().join("escaped").exists());
    }

    #[tokio::test]
    async fn zip_archives_are_extracted() {
        let folder = tempfile::tempdir().unwrap();
        let archive = folder.path().join("archive");
        let target = folder.path().join("target");
        let mut writer = zip::ZipWriter::new(File::create(&archive).unwrap());
        writer
            .start_file("bin/server", zip::write::SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"hi").unwrap();
        writer.finish().unwrap();

        extract("a.zip", &archive, &target).await.unwrap();
        assert_eq!(fs::read(target.join("bin/server")).unwrap(), b"hi");
    }
}
