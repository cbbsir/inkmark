use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::commands::fs::atomic_write_bytes;
use crate::state::InitialFiles;

fn default_plantuml_mode() -> String {
    "local".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub auto_save: bool,
    pub auto_save_delay_ms: u64,
    pub image_asset_strategy: String,
    pub font_size: u32,
    pub max_width: u32,
    pub focus_mode: bool,
    pub typewriter_mode: bool,
    pub recent_files: Vec<String>,
    pub recent_folders: Vec<String>,
    #[serde(default = "default_plantuml_mode")]
    pub plantuml_mode: String,
    #[serde(default)]
    pub plantuml_path: String,
    #[serde(default)]
    pub plantuml_server_url: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "github".to_string(),
            auto_save: true,
            auto_save_delay_ms: 1500,
            image_asset_strategy: "assets".to_string(),
            font_size: 16,
            max_width: 860,
            focus_mode: false,
            typewriter_mode: false,
            recent_files: Vec::new(),
            recent_folders: Vec::new(),
            plantuml_mode: default_plantuml_mode(),
            plantuml_path: String::new(),
            plantuml_server_url: String::new(),
        }
    }
}

fn config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed resolving app config dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating config dir: {e}"))?;
    Ok(dir.join("settings.json"))
}

fn themes_dir_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed resolving app config dir: {e}"))?
        .join("themes");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating themes dir: {e}"))?;
    let readme = dir.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(
            &readme,
            "Place custom .css theme files in this folder to use them in MdEditor.\n\
             Override CSS variables on :root or target .inkmark-editor elements.\n\
             Example:\n\
             :root {\n\
               --bg-primary: #faf8f5;\n\
               --text-primary: #2c2a29;\n\
               --accent: #0f766e;\n\
             }\n",
        );
    }
    Ok(dir)
}

#[tauri::command]
pub fn load_settings(app: AppHandle) -> Result<AppSettings, String> {
    let path = config_file_path(&app)?;
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed reading settings: {e}"))?;
    Ok(serde_json::from_str(&raw).unwrap_or_default())
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    let path = config_file_path(&app)?;
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed serializing settings: {e}"))?;
    atomic_write_bytes(&path, json.as_bytes())
}

#[tauri::command]
pub fn list_custom_themes(app: AppHandle) -> Result<Vec<String>, String> {
    let dir = themes_dir_path(&app)?;
    let mut names = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Failed listing themes: {e}"))?.flatten() {
        let path = entry.path();
        if path.is_file()
            && path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.eq_ignore_ascii_case("css"))
                .unwrap_or(false)
        {
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                names.push(stem.to_string());
            }
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
pub fn read_custom_theme(app: AppHandle, name: String) -> Result<String, String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("Invalid theme name".to_string());
    }
    let dir = themes_dir_path(&app)?;
    let path = dir.join(format!("{name}.css"));
    fs::read_to_string(&path).map_err(|e| format!("Failed reading custom theme {name}: {e}"))
}

#[tauri::command]
pub fn get_themes_folder_path(app: AppHandle) -> Result<String, String> {
    let dir = themes_dir_path(&app)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn get_initial_files(initial_files: State<'_, InitialFiles>) -> Vec<String> {
    if let Ok(mut guard) = initial_files.0.lock() {
        std::mem::take(&mut *guard)
    } else {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_settings_json_deserializes_with_plantuml_defaults() {
        let legacy_json = r#"{
            "theme": "night",
            "autoSave": true,
            "autoSaveDelayMs": 1500,
            "imageAssetStrategy": "assets",
            "fontSize": 16,
            "maxWidth": 860,
            "focusMode": false,
            "typewriterMode": false,
            "recentFiles": [],
            "recentFolders": []
        }"#;

        let parsed: AppSettings = serde_json::from_str(legacy_json).expect("legacy JSON should parse");
        assert_eq!(parsed.theme, "night");
        assert_eq!(parsed.plantuml_mode, "local");
        assert_eq!(parsed.plantuml_path, "");
        assert_eq!(parsed.plantuml_server_url, "");
    }
}
