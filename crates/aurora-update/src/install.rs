use std::path::Path;

use aurora_core::AppError;
use reqwest::Url;
use tokio::fs::File;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::http_client;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum InstallerKind {
    Executable,
    Package,
}

/// Download the installer at `download_url` and start it. The installer closes
/// the app itself, so this does not wait for it.
pub async fn install(download_url: &str) -> Result<(), AppError> {
    let url = Url::parse(download_url)
        .map_err(|e| AppError::Update(format!("Invalid download address: {e}")))?;
    let kind = installer_kind(&url).ok_or_else(|| {
        AppError::Update("The release has no installer for this platform".to_string())
    })?;

    // A new folder with a random name, so no other program can have put files
    // there for the installer to load.
    let folder = tempfile::Builder::new()
        .prefix("aurora-update-")
        .tempdir()
        .map_err(|e| AppError::Update(format!("Failed to create a folder: {e}")))?;
    let file = folder.path().join(match kind {
        InstallerKind::Executable => "aurora-setup.exe",
        InstallerKind::Package => "aurora-setup.msi",
    });
    download(url, &file).await?;

    let mut command = match kind {
        InstallerKind::Executable => Command::new(&file),
        InstallerKind::Package => {
            let mut command = Command::new("msiexec");
            command.arg("/i").arg(&file).arg("/passive");
            command
        }
    };
    command
        .spawn()
        .map_err(|e| AppError::Update(format!("Failed to start the installer: {e}")))?;
    // The installer still needs its file.
    let _ = folder.keep();
    Ok(())
}

fn installer_kind(url: &Url) -> Option<InstallerKind> {
    if !cfg!(windows) {
        return None;
    }
    let path = url.path().to_ascii_lowercase();
    if path.ends_with(".exe") {
        Some(InstallerKind::Executable)
    } else if path.ends_with(".msi") {
        Some(InstallerKind::Package)
    } else {
        None
    }
}

async fn download(url: Url, file: &Path) -> Result<(), AppError> {
    let failed = |e: reqwest::Error| AppError::Update(format!("Download failed: {e}"));
    let mut response = http_client()?
        .get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(failed)?;
    let mut output = File::create(file).await?;
    while let Some(chunk) = response.chunk().await.map_err(failed)? {
        output.write_all(&chunk).await?;
    }
    // `sync_all` does not report an error of the last write.
    output.flush().await?;
    output.sync_all().await?;
    Ok(())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn only_direct_installer_links_are_accepted() {
        let kind = |url: &str| installer_kind(&Url::parse(url).unwrap());
        assert_eq!(
            kind("https://x.test/Aurora_1.0.0_x64-setup.EXE?token=a"),
            Some(InstallerKind::Executable)
        );
        assert_eq!(kind("https://x.test/a.msi"), Some(InstallerKind::Package));
        assert_eq!(kind("https://x.test/releases/tag/v1.0.0"), None);
        assert_eq!(kind("https://x.test/page?file=a.exe"), None);
    }
}
