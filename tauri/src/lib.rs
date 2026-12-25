mod cleanup;
mod events;
mod setup;
mod window;

use tauri::{RunEvent, WindowEvent};
use tauri_plugin_prevent_default::Flags;

/// Wayland compositors can restore the main window with an inflated scale, so
/// Linux does not remember its size.
const WINDOWS_WITHOUT_SAVED_STATE: &[&str] = if cfg!(target_os = "linux") {
    &["main"]
} else {
    &[]
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Changing the environment is only safe before other threads start.
    #[cfg(target_os = "linux")]
    window::apply_wayland_fixes();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_prevent_default::Builder::new()
                .with_flags(Flags::keyboard())
                .build(),
        )
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(WINDOWS_WITHOUT_SAVED_STATE)
                .build(),
        )
        .plugin(tauri_plugin_deep_link::init());

    // Development builds may run next to an installed app.
    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
        use tauri::{Emitter, Manager};
        if let Some(url) = args.iter().find(|arg| arg.starts_with("aurora://")) {
            let _ = app.emit("aurora-deep-link", url);
        }
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    builder
        .setup(setup::setup)
        .invoke_handler(tauri::generate_handler![
            // Agent
            aurora_commands::agent_plan_step,
            aurora_commands::agent_approve_tool,
            aurora_commands::agent_decline_tool,
            aurora_commands::agent_stop_run,
            aurora_commands::agent_clear_thread,
            aurora_commands::agent_btw,
            aurora_commands::ai_inline_complete,
            aurora_commands::agent_transcribe,
            aurora_commands::agent_file_context,
            aurora_commands::agent_skills,
            aurora_commands::agent_mcp,
            aurora_commands::agent_get_workspace,
            aurora_commands::agent_set_workspace,
            aurora_commands::agent_session_title,
            aurora_commands::agent_get_thinking,
            aurora_commands::agent_update_settings,
            // Agent sessions
            aurora_commands::agent_session_hydrate,
            aurora_commands::agent_session_upsert,
            aurora_commands::agent_session_rename,
            aurora_commands::agent_session_replace_messages,
            aurora_commands::agent_session_delete,
            aurora_commands::agent_session_prune,
            // AI
            aurora_commands::ai_save_api_key,
            aurora_commands::ai_delete_api_key,
            aurora_commands::ai_provider_status,
            aurora_commands::ai_fetch_models,
            // Config
            aurora_commands::config_get,
            aurora_commands::config_save_global,
            // Files
            aurora_commands::read_dir,
            aurora_commands::search_files,
            aurora_commands::search_in_files,
            aurora_commands::read_file_content,
            aurora_commands::read_file_base64,
            aurora_commands::write_file_content,
            aurora_commands::path_exists,
            aurora_commands::create_path,
            aurora_commands::delete_path,
            aurora_commands::copy_path,
            aurora_commands::rename_path,
            aurora_commands::move_path,
            aurora_commands::select_folder,
            aurora_commands::select_file,
            // Git
            aurora_commands::git_root,
            aurora_commands::git_current_branch,
            aurora_commands::git_log,
            aurora_commands::git_file_log,
            aurora_commands::git_file_at_commit,
            aurora_commands::git_commit_files,
            aurora_commands::git_status,
            aurora_commands::git_diff_unstaged,
            aurora_commands::git_diff_staged,
            aurora_commands::git_add,
            aurora_commands::git_reset,
            aurora_commands::git_restore,
            aurora_commands::git_clean,
            aurora_commands::git_commit,
            aurora_commands::git_push,
            aurora_commands::git_pull,
            aurora_commands::git_fetch_prune,
            aurora_commands::git_checkout,
            aurora_commands::git_merge,
            aurora_commands::git_rebase,
            aurora_commands::git_branch_list,
            aurora_commands::git_branch_create,
            aurora_commands::git_branch_rename,
            aurora_commands::git_remote_branch_rename,
            aurora_commands::git_branch_delete,
            // LSP
            aurora_commands::lsp_ensure_and_start,
            aurora_commands::lsp_send,
            // Terminals
            aurora_commands::pty_spawn,
            aurora_commands::pty_write,
            aurora_commands::pty_resize,
            aurora_commands::pty_kill,
            // System
            aurora_commands::get_system_info,
            aurora_commands::read_shell_history,
            aurora_commands::get_available_commands,
            // UI state
            aurora_commands::state_get,
            aurora_commands::state_update_sidebar,
            aurora_commands::state_update_pinned_tabs,
            aurora_commands::state_update_section_visibility,
            aurora_commands::state_update_tabs,
            aurora_commands::state_set_project_dir,
            aurora_commands::state_set_workspace_cwd,
            aurora_commands::state_update_checked_branches,
            // Updates
            aurora_commands::update_check,
            aurora_commands::update_dismiss,
            aurora_commands::update_install,
            // Watch
            aurora_commands::watch_files,
            aurora_commands::watch_directory,
            aurora_commands::watch_git,
            aurora_commands::unwatch_git,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::Destroyed,
                ..
            } => cleanup::release_window(app, &label),
            RunEvent::Exit => cleanup::stop_processes(app),
            _ => {}
        });
}
