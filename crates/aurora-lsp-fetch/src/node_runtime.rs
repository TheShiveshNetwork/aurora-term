use std::path::{Path, PathBuf};

use aurora_core::AppError;
use tokio::fs;

use crate::download::install;
use crate::manifest::Archive;
use crate::platform;

const VERSION: &str = "v22.11.0";
/// From <https://nodejs.org/dist/v22.11.0/SHASUMS256.txt>.
const CHECKSUMS: &[(&str, &str)] = &[
    (
        "win-x64",
        "905373a059aecaf7f48c1ce10ffbd5334457ca00f678747f19db5ea7d256c236",
    ),
    (
        "win-arm64",
        "b9ff5a6b6ffb68a0ffec82cc5664ed48247dabbd25ee6d129facd2f65a8ca80d",
    ),
    (
        "darwin-x64",
        "668d30b9512137b5f5baeef6c1bb4c46efff9a761ba990a034fb6b28b9da2465",
    ),
    (
        "darwin-arm64",
        "2e89afe6f4e3aa6c7e21c560d8a0453d84807e97850bbb819b998531a22bdfde",
    ),
    (
        "linux-x64",
        "4f862bab52039835efbe613b532238b6e4dde98d139a34e6923193e073438b13",
    ),
    (
        "linux-arm64",
        "27453f7a0dd6b9e6738f1f6ea6a09b102ec7aa484de1e39d6a1c3608ad47aa6a",
    ),
];
const INSTALLED_MARKER: &str = ".installed";

/// The user's own Node.js, or else a portable one that is installed once. The
/// caller must not run this concurrently.
pub(crate) async fn ensure(http: &reqwest::Client, cache_dir: &Path) -> Result<PathBuf, AppError> {
    if let Ok(node) = which::which("node") {
        return Ok(node);
    }

    let platform = platform::current()?;
    let release = format!("node-{VERSION}-{platform}");
    let folder = cache_dir.join("runtime").join("node");
    let program = if cfg!(windows) {
        folder.join(&release).join("node.exe")
    } else {
        folder.join(&release).join("bin").join("node")
    };
    let marker = folder.join(INSTALLED_MARKER);
    if fs::try_exists(&marker).await? && fs::try_exists(&program).await? {
        return Ok(program);
    }

    let checksum = CHECKSUMS
        .iter()
        .find(|(name, _)| *name == platform)
        .map(|(_, checksum)| checksum.to_string())
        .ok_or_else(|| AppError::Lsp(format!("Node.js is not available for {platform}")))?;
    let extension = if cfg!(windows) { "zip" } else { "tar.gz" };
    let archive = Archive {
        url: format!("https://nodejs.org/dist/{VERSION}/{release}.{extension}"),
        sha256: checksum,
    };
    tracing::info!("Installing Node.js {VERSION} for language servers");
    install(http, &archive, &folder).await?;
    fs::write(marker, "").await?;
    Ok(program)
}
