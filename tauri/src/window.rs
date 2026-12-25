use std::error::Error;

use tauri::{App, Manager};

pub(crate) fn customize_main_window(app: &App) -> Result<(), Box<dyn Error>> {
    let window = app
        .get_webview_window("main")
        .ok_or("The main window is missing")?;

    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSColor, NSWindow};

        window.set_title_bar_style(tauri::TitleBarStyle::Transparent)?;
        // SAFETY: the pointer comes from a window that is alive, and setup runs
        // on the main thread, where AppKit objects may be used.
        let ns_window = unsafe { &*window.ns_window()?.cast::<NSWindow>() };
        let background =
            NSColor::colorWithRed_green_blue_alpha(10.0 / 255.0, 13.0 / 255.0, 20.0 / 255.0, 1.0);
        ns_window.setBackgroundColor(Some(&background));
    }

    // The app draws its own title bar.
    #[cfg(not(target_os = "macos"))]
    window.set_decorations(false)?;

    Ok(())
}

/// Some graphics drivers show a blank window on Wayland otherwise.
#[cfg(target_os = "linux")]
pub(crate) fn apply_wayland_fixes() {
    let is_wayland = std::env::var("XDG_SESSION_TYPE")
        .map(|session| session == "wayland")
        .unwrap_or_else(|_| std::env::var_os("WAYLAND_DISPLAY").is_some());
    if is_wayland {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
    }
}
