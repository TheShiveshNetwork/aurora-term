use std::path::PathBuf;

use aurora_core::AppError;
use tokio::process::Command;

/// The command that starts the agent: from source in a development checkout,
/// otherwise the binary bundled next to the app.
pub(crate) fn agent_command(port: u16) -> Result<Command, AppError> {
    let mut command = match development_workspace() {
        Some(workspace) => {
            // On Windows pnpm is a .cmd script, which only cmd can run.
            let mut command = if cfg!(windows) {
                let mut command = Command::new("cmd");
                command.args(["/c", "pnpm"]);
                command
            } else {
                Command::new("pnpm")
            };
            command
                .args(["--dir", "packages/aurora-agent", "dev"])
                .current_dir(workspace);
            command
        }
        None => Command::new(bundled_binary()?),
    };
    command.args(["--port", &port.to_string()]);
    Ok(command)
}

fn development_workspace() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    let current = std::env::current_dir().ok()?;
    current
        .ancestors()
        .find(|folder| folder.join("pnpm-workspace.yaml").exists())
        .map(PathBuf::from)
}

fn bundled_binary() -> Result<PathBuf, AppError> {
    let executable = std::env::current_exe()
        .map_err(|e| AppError::Sidecar(format!("Failed to locate the app: {e}")))?;
    let binary = executable.with_file_name(format!("aurora-agent{}", std::env::consts::EXE_SUFFIX));
    if binary.exists() {
        Ok(binary)
    } else {
        Err(AppError::Sidecar(format!(
            "The agent binary is missing: {}",
            binary.display()
        )))
    }
}
