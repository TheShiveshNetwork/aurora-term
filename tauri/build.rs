//! Bundles the agent: Bun compiles it to a single binary, and `rustc` compiles
//! the wrapper that starts this binary with the right environment.

use std::error::Error;
use std::path::Path;
use std::process::Command;

fn main() -> Result<(), Box<dyn Error>> {
    let target = std::env::var("TARGET")?;
    let is_release = std::env::var("PROFILE")? == "release";
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR")?;
    let manifest_dir = Path::new(&manifest_dir);

    let agent_dir = manifest_dir.join("../packages/aurora-agent");
    let wrapper_source = manifest_dir.join("src/agent_wrapper.rs");
    println!("cargo:rerun-if-changed={}", agent_dir.join("src").display());
    println!("cargo:rerun-if-changed={}", wrapper_source.display());

    let binaries_dir = manifest_dir.join("binaries");
    std::fs::create_dir_all(&binaries_dir)?;
    let suffix = if target.contains("windows") {
        ".exe"
    } else {
        ""
    };
    let agent = binaries_dir.join(format!("aurora-agent-real-{target}{suffix}"));
    let wrapper = binaries_dir.join(format!("aurora-agent-{target}{suffix}"));

    if is_bun_installed() {
        compile_agent(&agent_dir, &agent, &target)?;
        compile_wrapper(&wrapper_source, &wrapper, &target)?;
    } else if is_release {
        return Err("release builds need Bun to compile the agent (https://bun.sh)".into());
    } else {
        println!("cargo:warning=Bun was not found, so this debug build has no bundled agent.");
        // Tauri requires that the bundled files exist.
        for path in [&agent, &wrapper] {
            if !path.exists() {
                std::fs::write(path, "placeholder")?;
            }
        }
    }

    tauri_build::try_build(tauri_build::Attributes::new())?;
    Ok(())
}

fn bun() -> Command {
    if cfg!(target_os = "windows") {
        // npm installs Bun as a `.cmd` file, which only a shell can start.
        let mut command = Command::new("cmd");
        command.args(["/c", "bun"]);
        command
    } else {
        Command::new("bun")
    }
}

fn is_bun_installed() -> bool {
    bun()
        .arg("--version")
        .output()
        .is_ok_and(|output| output.status.success())
}

fn compile_agent(agent_dir: &Path, output: &Path, target: &str) -> Result<(), Box<dyn Error>> {
    let mut command = bun();
    command
        .current_dir(agent_dir)
        .args(["build", "./src/index.ts", "--compile", "--minify"])
        // Native modules cannot be part of the binary.
        .args(["--external", "@libsql/*", "--external", "@libsql/client"])
        .arg("--outfile")
        .arg(output);

    let bun_target = match target {
        "x86_64-pc-windows-msvc" => Some("bun-windows-x64"),
        "x86_64-apple-darwin" => Some("bun-darwin-x64"),
        "aarch64-apple-darwin" => Some("bun-darwin-arm64"),
        "x86_64-unknown-linux-gnu" => Some("bun-linux-x64"),
        "aarch64-unknown-linux-gnu" => Some("bun-linux-arm64"),
        _ => None,
    };
    if let Some(bun_target) = bun_target {
        command.args(["--target", bun_target]);
    }
    run(&mut command)
}

fn compile_wrapper(source: &Path, output: &Path, target: &str) -> Result<(), Box<dyn Error>> {
    run(Command::new("rustc")
        .args(["--edition", "2021", "--target", target])
        .arg(source)
        .arg("-o")
        .arg(output)
        .env("TARGET_TRIPLE", target))
}

fn run(command: &mut Command) -> Result<(), Box<dyn Error>> {
    let status = command.status()?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{command:?} failed: {status}").into())
    }
}
