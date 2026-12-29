pub mod commands;
pub mod menu;
pub mod state;

use std::path::PathBuf;

use percent_encoding::percent_decode_str;
use tauri::{Emitter, Manager, RunEvent};

use crate::commands::fs::mime_for_extension;
use crate::state::{AllowedRoots, InitialFiles, SelfWriteTracker, WatcherState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AllowedRoots::default())
        .manage(InitialFiles::default())
        .manage(SelfWriteTracker::default())
        .manage(WatcherState::default())
        .register_uri_scheme_protocol("inkmark-local", |ctx, request| {
            let uri = request.uri();
            let raw_query = uri.query().unwrap_or("");
            let path_param = raw_query
                .split('&')
                .find_map(|pair| pair.strip_prefix("path="))
                .unwrap_or("");

            let decoded = percent_decode_str(path_param).decode_utf8_lossy().into_owned();
            let target = PathBuf::from(&decoded);

            let allowed = ctx
                .app_handle()
                .try_state::<AllowedRoots>()
                .map(|s| s.is_allowed(&target))
                .unwrap_or(false);

            if !allowed {
                return tauri::http::Response::builder()
                    .status(403)
                    .body(b"Forbidden".to_vec())
                    .unwrap();
            }

            match std::fs::read(&target) {
                Ok(bytes) => {
                    let mime = mime_for_extension(&target);
                    tauri::http::Response::builder()
                        .status(200)
                        .header("Content-Type", mime)
                        .header("Cache-Control", "no-cache")
                        .body(bytes)
                        .unwrap()
                }
                Err(_) => tauri::http::Response::builder()
                    .status(404)
                    .body(b"Not Found".to_vec())
                    .unwrap(),
            }
        })
        .setup(|app| {
            menu::setup_native_menu(app)?;

            // Collect any Markdown paths passed via CLI arguments
            let cli_files: Vec<String> = std::env::args()
                .skip(1)
                .filter(|arg| {
                    let p = PathBuf::from(arg);
                    p.is_file() && commands::fs::is_markdown_file(&p)
                })
                .collect();
            if !cli_files.is_empty() {
                if let Some(state) = app.try_state::<InitialFiles>() {
                    if let Ok(mut guard) = state.0.lock() {
                        guard.extend(cli_files);
                    }
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::fs::read_markdown_file,
            commands::fs::write_markdown_file,
            commands::fs::list_workspace_tree,
            commands::fs::create_file,
            commands::fs::create_directory,
            commands::fs::rename_path,
            commands::fs::delete_path,
            commands::fs::save_image_asset,
            commands::fs::read_image_base64,
            commands::fs::write_text_export,
            commands::search::search_workspace,
            commands::watcher::watch_workspace,
            commands::watcher::watch_file,
            commands::config::load_settings,
            commands::config::save_settings,
            commands::config::list_custom_themes,
            commands::config::read_custom_theme,
            commands::config::get_themes_folder_path,
            commands::config::get_initial_files,
            commands::diagram::render_plantuml,
        ])
        .build(tauri::generate_context!())
        .expect("error while building MdEditor application");

    app.run(|app_handle, event| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = event {
            let paths: Vec<String> = urls
                .into_iter()
                .filter_map(|u| {
                    u.to_file_path()
                        .ok()
                        .map(|p| p.to_string_lossy().into_owned())
                })
                .collect();

            if !paths.is_empty() {
                if let Some(state) = app_handle.try_state::<InitialFiles>() {
                    if let Ok(mut guard) = state.0.lock() {
                        guard.extend(paths.clone());
                    }
                }
                let _ = app_handle.emit("file-opened", paths);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}
