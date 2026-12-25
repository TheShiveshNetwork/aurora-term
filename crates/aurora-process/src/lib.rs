//! Running helper programs in the background and ending them together with
//! everything they started.

use std::io;
use std::process::Command;

/// Configure `command` to run without a console window, in its own process group
/// so that `kill_tree` can reach its descendants.
pub fn run_in_background(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
}

/// Kill a child started with `run_in_background`, along with its descendants.
/// Killing only the child would orphan them: the agent and most language servers
/// run behind a launcher process.
pub async fn kill_tree(child: &mut tokio::process::Child) -> io::Result<()> {
    if let Some(pid) = child.id() {
        // The child itself is killed below even when this fails.
        let _ = tree_killer(pid)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .await;
    }
    child.kill().await
}

#[cfg(windows)]
fn tree_killer(pid: u32) -> tokio::process::Command {
    let mut command = tokio::process::Command::new("taskkill");
    command.args(["/F", "/T", "/PID", &pid.to_string()]);
    run_in_background(command.as_std_mut());
    command
}

#[cfg(unix)]
fn tree_killer(pid: u32) -> tokio::process::Command {
    let mut command = tokio::process::Command::new("kill");
    command.args(["-KILL", "--", &format!("-{pid}")]);
    command
}

#[cfg(test)]
mod tests {
    use std::process::Stdio;
    use std::time::Duration;

    use tokio::io::AsyncReadExt;

    use super::*;

    /// The grandchild inherits stdout, so the pipe only closes once it is gone.
    #[tokio::test]
    async fn descendants_die_with_the_child() {
        let mut command = if cfg!(windows) {
            let mut command = tokio::process::Command::new("cmd");
            command.args(["/c", "ping -n 60 127.0.0.1"]);
            command
        } else {
            let mut command = tokio::process::Command::new("sh");
            command.args(["-c", "sleep 60; true"]);
            command
        };
        run_in_background(command.as_std_mut());
        let mut child = command.stdout(Stdio::piped()).spawn().unwrap();
        let mut stdout = child.stdout.take().unwrap();
        tokio::time::sleep(Duration::from_millis(500)).await;

        kill_tree(&mut child).await.unwrap();
        let mut output = Vec::new();
        tokio::time::timeout(Duration::from_secs(5), stdout.read_to_end(&mut output))
            .await
            .expect("a descendant is still running")
            .unwrap();
    }
}
