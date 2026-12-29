use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use chrono::Local;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::state::{AllowedRoots, SelfWriteTracker};

const IGNORED_NAMES: &[&str] = &[".git", "node_modules", "target", "dist", ".DS_Store"];
const MARKDOWN_EXTS: &[&str] = &["md", "markdown", "mdown", "mkd"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileData {
    pub path: String,
    pub content: String,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub children: Option<Vec<FileTreeNode>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedImageResult {
    pub relative_path: String,
    pub absolute_path: String,
}

pub fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| MARKDOWN_EXTS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_ignored_entry(name: &str) -> bool {
    if IGNORED_NAMES.contains(&name) {
        return true;
    }
    name.starts_with('.')
}

pub fn modified_ms_for(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Atomically writes UTF-8 content to `path` via a temp file in the same directory.
pub fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid path (no parent directory): {}", path.display()))?;
    if !parent.exists() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let tmp_name = format!(".inkmark_tmp_{pid}_{nanos}");
    let tmp_path = parent.join(tmp_name);

    fs::write(&tmp_path, bytes).map_err(|e| format!("Failed writing temp file: {e}"))?;
    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed renaming temp file to target: {e}"));
    }
    Ok(())
}

pub fn scan_directory_tree(root: &Path, depth: usize) -> Result<Vec<FileTreeNode>, String> {
    if depth > 12 {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(root)
        .map_err(|e| format!("Failed reading directory {}: {e}", root.display()))?;

    let mut nodes: Vec<FileTreeNode> = Vec::new();
    for entry in entries.flatten() {
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if is_ignored_entry(&file_name) {
            continue;
        }
        let path = entry.path();
        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => continue,
        };
        if file_type.is_symlink() {
            continue;
        }
        if file_type.is_dir() {
            let children = scan_directory_tree(&path, depth + 1).unwrap_or_default();
            nodes.push(FileTreeNode {
                name: file_name,
                path: path.to_string_lossy().into_owned(),
                is_dir: true,
                children: Some(children),
            });
        } else if file_type.is_file() && is_markdown_file(&path) {
            nodes.push(FileTreeNode {
                name: file_name,
                path: path.to_string_lossy().into_owned(),
                is_dir: false,
                children: None,
            });
        }
    }

    nodes.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(nodes)
}

fn sanitize_image_filename(raw: &str) -> (String, String) {
    let trimmed = raw.trim();
    let path = Path::new(trimmed);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| matches!(s.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"))
        .unwrap_or_else(|| "png".to_string());

    let stem_raw = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");

    let stem: String = stem_raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();

    let clean_stem = stem.trim_matches('-').to_string();
    let final_stem = if clean_stem.is_empty() {
        "image".to_string()
    } else {
        clean_stem
    };
    (final_stem, ext)
}

pub fn save_image_asset_impl(
    doc_path: &Path,
    file_name: &str,
    bytes: &[u8],
    strategy: &str,
) -> Result<SavedImageResult, String> {
    let doc_dir = doc_path
        .parent()
        .ok_or_else(|| format!("Invalid document path: {}", doc_path.display()))?;

    let folder_name = if strategy == "filename_assets" {
        let doc_stem = doc_path
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("document");
        format!("{doc_stem}.assets")
    } else {
        "assets".to_string()
    };

    let target_dir = doc_dir.join(&folder_name);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating image asset directory: {e}"))?;

    let (stem, ext) = sanitize_image_filename(file_name);
    let mut candidate_name = format!("{stem}.{ext}");
    let mut candidate_path = target_dir.join(&candidate_name);

    if candidate_path.exists() {
        let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
        candidate_name = format!("{stem}-{stamp}.{ext}");
        candidate_path = target_dir.join(&candidate_name);
        let mut idx = 1usize;
        while candidate_path.exists() {
            candidate_name = format!("{stem}-{stamp}-{idx}.{ext}");
            candidate_path = target_dir.join(&candidate_name);
            idx += 1;
        }
    }

    atomic_write_bytes(&candidate_path, bytes)?;

    Ok(SavedImageResult {
        relative_path: format!("./{folder_name}/{candidate_name}"),
        absolute_path: candidate_path.to_string_lossy().into_owned(),
    })
}

pub fn mime_for_extension(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("ico") => "image/x-icon",
        _ => "application/octet-stream",
    }
}

#[tauri::command]
pub fn read_markdown_file(
    path: String,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<FileData, String> {
    let p = PathBuf::from(&path);
    let content = fs::read_to_string(&p)
        .map_err(|e| format!("Failed reading file {}: {e}", p.display()))?;
    allowed_roots.allow_file_parent(&p);
    Ok(FileData {
        path,
        content,
        modified_ms: modified_ms_for(&p),
    })
}

#[tauri::command]
pub fn write_markdown_file(
    path: String,
    content: String,
    self_writes: State<'_, SelfWriteTracker>,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<u64, String> {
    let p = PathBuf::from(&path);
    allowed_roots.allow_file_parent(&p);
    self_writes.record_write(&p);
    atomic_write_bytes(&p, content.as_bytes())?;
    // Re-record after rename so canonical path matches the newly replaced inode
    self_writes.record_write(&p);
    Ok(modified_ms_for(&p))
}

#[tauri::command]
pub fn list_workspace_tree(
    root: String,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<Vec<FileTreeNode>, String> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err(format!("Workspace path is not a directory: {root}"));
    }
    allowed_roots.allow_dir(&root_path);
    scan_directory_tree(&root_path, 0)
}

#[tauri::command]
pub fn create_file(
    path: String,
    initial_content: Option<String>,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<FileData, String> {
    let p = PathBuf::from(&path);
    if p.exists() {
        return Err(format!("File already exists: {path}"));
    }
    let content = initial_content.unwrap_or_default();
    atomic_write_bytes(&p, content.as_bytes())?;
    allowed_roots.allow_file_parent(&p);
    Ok(FileData {
        path,
        content,
        modified_ms: modified_ms_for(&p),
    })
}

#[tauri::command]
pub fn create_directory(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| format!("Failed creating directory {path}: {e}"))
}

#[tauri::command]
pub fn rename_path(old_path: String, new_path: String) -> Result<(), String> {
    let target = Path::new(&new_path);
    if target.exists() {
        return Err(format!("Target already exists: {new_path}"));
    }
    fs::rename(&old_path, &new_path)
        .map_err(|e| format!("Failed renaming {old_path} to {new_path}: {e}"))
}

#[tauri::command]
pub fn delete_path(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Ok(());
    }
    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| format!("Failed deleting directory {path}: {e}"))
    } else {
        fs::remove_file(p).map_err(|e| format!("Failed deleting file {path}: {e}"))
    }
}

#[tauri::command]
pub fn save_image_asset(
    doc_path: String,
    file_name: String,
    bytes: Vec<u8>,
    strategy: String,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<SavedImageResult, String> {
    let p = PathBuf::from(&doc_path);
    allowed_roots.allow_file_parent(&p);
    save_image_asset_impl(&p, &file_name, &bytes, &strategy)
}

#[tauri::command]
pub fn read_image_base64(
    doc_path: String,
    src_path: String,
    allowed_roots: State<'_, AllowedRoots>,
) -> Result<String, String> {
    let resolved = if Path::new(&src_path).is_absolute() {
        PathBuf::from(&src_path)
    } else {
        let base = Path::new(&doc_path)
            .parent()
            .ok_or_else(|| "Invalid document path".to_string())?;
        base.join(&src_path)
    };
    if !allowed_roots.is_allowed(&resolved) {
        return Err(format!("Access denied for asset path: {}", resolved.display()));
    }
    let data = fs::read(&resolved).map_err(|e| format!("Failed reading image: {e}"))?;
    let mime = mime_for_extension(&resolved);
    let encoded = base64::engine::general_purpose::STANDARD.encode(data);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[tauri::command]
pub fn write_text_export(path: String, content: String) -> Result<(), String> {
    atomic_write_bytes(Path::new(&path), content.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_atomic_write_and_utf8_roundtrip() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("notes.md");
        let content = "# 你好 MdEditor\n\n- [x] 任务项\n- Emoji ✨\n";

        atomic_write_bytes(&file_path, content.as_bytes()).unwrap();
        let read_back = fs::read_to_string(&file_path).unwrap();
        assert_eq!(read_back, content);

        // Ensure no leftover temp files
        let count = fs::read_dir(dir.path()).unwrap().count();
        assert_eq!(count, 1);
    }

    #[test]
    fn test_scan_directory_tree_sorts_and_ignores() {
        let dir = tempdir().unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();
        fs::write(dir.path().join(".git/config"), "ignored").unwrap();
        fs::create_dir(dir.path().join("node_modules")).unwrap();
        fs::write(dir.path().join("node_modules/readme.md"), "ignored").unwrap();
        fs::create_dir(dir.path().join("zeta")).unwrap();
        fs::create_dir(dir.path().join("alpha")).unwrap();
        fs::write(dir.path().join("alpha/sub.md"), "# sub").unwrap();
        fs::write(dir.path().join("b-file.md"), "# b").unwrap();
        fs::write(dir.path().join("a-file.markdown"), "# a").unwrap();
        fs::write(dir.path().join("ignored.txt"), "txt").unwrap();

        let tree = scan_directory_tree(dir.path(), 0).unwrap();
        let names: Vec<&str> = tree.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, vec!["alpha", "zeta", "a-file.markdown", "b-file.md"]);
        assert!(tree[0].is_dir);
        assert_eq!(tree[0].children.as_ref().unwrap().len(), 1);
    }

    #[test]
    fn test_save_image_asset_strategies_and_dedup() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("guide.md");
        fs::write(&doc, "# Guide").unwrap();

        let bytes = vec![137u8, 80, 78, 71];
        let r1 = save_image_asset_impl(&doc, "shot.png", &bytes, "assets").unwrap();
        assert_eq!(r1.relative_path, "./assets/shot.png");
        assert!(Path::new(&r1.absolute_path).exists());

        // Second save with same name must not overwrite the first
        let r2 = save_image_asset_impl(&doc, "shot.png", &bytes, "assets").unwrap();
        assert_ne!(r2.relative_path, r1.relative_path);
        assert!(r2.relative_path.starts_with("./assets/shot-"));
        assert!(Path::new(&r2.absolute_path).exists());

        // Filename-scoped assets strategy
        let r3 = save_image_asset_impl(&doc, "diagram.webp", &bytes, "filename_assets").unwrap();
        assert_eq!(r3.relative_path, "./guide.assets/diagram.webp");
        assert!(Path::new(&r3.absolute_path).exists());
    }
}
