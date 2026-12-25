//! Starts the bundled agent with the environment that its native modules need.
//!
//! `build.rs` compiles this file by itself with `rustc`, so it can only use the
//! standard library.

// Without this, Windows opens a console window for the wrapper.
#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

const LINUX_PACKAGE_NAMES: [&str; 2] = ["aurora-term", "aurora-app"];

fn main() -> ExitCode {
    match run() {
        Ok(code) => code,
        Err(error) => {
            eprintln!("aurora-agent: {error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<ExitCode, Box<dyn Error>> {
    let wrapper = std::env::current_exe()?;
    let wrapper_dir = wrapper.parent().ok_or("the wrapper has no directory")?;

    let agent_name = format!(
        "aurora-agent-real-{}{}",
        env!("TARGET_TRIPLE"),
        std::env::consts::EXE_SUFFIX
    );
    let agent = agent_directories(wrapper_dir)
        .into_iter()
        .map(|directory| directory.join(&agent_name))
        .find(|path| path.exists())
        .ok_or_else(|| format!("{agent_name} was not found"))?;

    let mut command = Command::new(&agent);
    command.args(std::env::args_os().skip(1));

    let node_modules = node_modules_directories(&agent, wrapper_dir)
        .into_iter()
        .find(|path| path.exists());
    if let Some(node_modules) = node_modules {
        command.env("NODE_PATH", node_modules);
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        // The agent is a console program. CREATE_NO_WINDOW alone can still let
        // a console flash up.
        command.creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS);
    }

    let status = command.status()?;
    Ok(if status.success() {
        ExitCode::SUCCESS
    } else {
        // There is no code if a signal ended the agent.
        let code = status.code().and_then(|code| u8::try_from(code).ok());
        code.map_or(ExitCode::FAILURE, ExitCode::from)
    })
}

fn agent_directories(wrapper_dir: &Path) -> Vec<PathBuf> {
    let linux_resources = |lib: PathBuf| {
        LINUX_PACKAGE_NAMES.map(|package| lib.join(package).join("resources/binaries"))
    };

    let mut directories = Vec::new();
    if let Some(app_image) = std::env::var_os("APPDIR") {
        directories.extend(linux_resources(Path::new(&app_image).join("usr/lib")));
    }
    let install_root = wrapper_dir.parent();
    if let Some(contents) = install_root.filter(|_| cfg!(target_os = "macos")) {
        directories.push(contents.join("Resources/binaries"));
    }
    directories.push(wrapper_dir.to_path_buf());
    directories.push(wrapper_dir.join("binaries"));
    if let Some(usr) = install_root {
        directories.extend(linux_resources(usr.join("lib")));
    }
    directories.push(wrapper_dir.join("resources/binaries"));
    directories
}

/// Where the native `@libsql` modules may be, which cannot be part of the
/// agent's binary.
fn node_modules_directories(agent: &Path, wrapper_dir: &Path) -> Vec<PathBuf> {
    let agent_dir = agent.parent();
    let resources = agent_dir.and_then(Path::parent);
    // The NSIS installer puts files from outside of `tauri/` into `_up_`.
    let installer_resources = wrapper_dir.join("_up_");
    // Only for development, so it comes last: code from the folder in which the
    // app happens to start must not win over the installed modules.
    let working_dir = std::env::current_dir().ok();

    [
        agent_dir,
        Some(wrapper_dir),
        resources,
        Some(&installer_resources),
        working_dir.as_deref(),
    ]
    .into_iter()
    .flatten()
    .map(|root| root.join("packages/aurora-agent/node_modules"))
    .collect()
}
