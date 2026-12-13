use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;

use notify::{Event, EventKind, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::commands::fs::{is_ignored_entry, is_markdown_file};
use crate::state::{SelfWriteTracker, WatcherState};

const SELF_WRITE_WINDOW: Duration = Duration::from_millis(900);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChangedPayload {
    pub path: String,
    pub kind: String,
}

fn should_skip_path(path: &Path) -> bool {
    path.components().any(|c| {
        c.as_os_str()
            .to_str()
            .map(is_ignored_entry)
            .unwrap_or(false)
    })
}

fn spawn_debounced_forwarder(
    app: AppHandle,
    rx: mpsc::Receiver<Event>,
    self_writes: SelfWriteTracker,
) {
    std::thread::spawn(move || {
        let mut pending_modified: HashSet<PathBuf> = HashSet::new();
        let mut pending_removed: HashSet<PathBuf> = HashSet::new();
        let mut tree_dirty = false;

        loop {
            match rx.recv_timeout(Duration::from_millis(220)) {
                Ok(event) => {
                    for path in event.paths {
                        if should_skip_path(&path) {
                            continue;
                        }
                        match event.kind {
                            EventKind::Create(_) => {
                                tree_dirty = true;
                            }
                            EventKind::Remove(_) => {
                                tree_dirty = true;
                                if is_markdown_file(&path) {
                                    pending_removed.insert(path);
                                }
                            }
                            EventKind::Modify(modify_kind) => {
                                if matches!(modify_kind, notify::event::ModifyKind::Name(_)) {
                                    tree_dirty = true;
                                }
                                if is_markdown_file(&path)
                                    && !self_writes.is_recent_self_write(&path, SELF_WRITE_WINDOW)
                                {
                                    pending_modified.insert(path);
                                }
                            }
                            _ => {}
                        }
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    if tree_dirty {
                        let _ = app.emit("tree-changed", ());
                        tree_dirty = false;
                    }
                    for path in pending_removed.drain() {
                        let _ = app.emit(
                            "file-changed",
                            FileChangedPayload {
                                path: path.to_string_lossy().into_owned(),
                                kind: "removed".to_string(),
                            },
                        );
                    }
                    for path in pending_modified.drain() {
                        if self_writes.is_recent_self_write(&path, SELF_WRITE_WINDOW) {
                            continue;
                        }
                        let _ = app.emit(
                            "file-changed",
                            FileChangedPayload {
                                path: path.to_string_lossy().into_owned(),
                                kind: "modified".to_string(),
                            },
                        );
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
}

#[tauri::command]
pub fn watch_workspace(
    root: String,
    app: AppHandle,
    watcher_state: State<'_, WatcherState>,
    self_writes: State<'_, SelfWriteTracker>,
) -> Result<(), String> {
    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err(format!("Not a directory: {root}"));
    }

    let (tx, rx) = mpsc::channel::<Event>();
    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        if let Ok(ev) = res {
            let _ = tx.send(ev);
        }
    })
    .map_err(|e| format!("Failed creating workspace watcher: {e}"))?;

    watcher
        .watch(&root_path, RecursiveMode::Recursive)
        .map_err(|e| format!("Failed watching workspace {root}: {e}"))?;

    spawn_debounced_forwarder(app, rx, self_writes.inner().clone());

    if let Ok(mut guard) = watcher_state.0.lock() {
        guard.workspace_watcher = Some(watcher);
        guard.workspace_root = Some(root_path);
    }
    Ok(())
}

#[tauri::command]
pub fn watch_file(
    path: String,
    app: AppHandle,
    watcher_state: State<'_, WatcherState>,
    self_writes: State<'_, SelfWriteTracker>,
) -> Result<(), String> {
    let file_path = PathBuf::from(&path);
    if !file_path.exists() {
        return Ok(());
    }

    let mut guard = watcher_state
        .0
        .lock()
        .map_err(|_| "Watcher lock poisoned".to_string())?;

    // Skip if already covered by workspace watcher
    if let Some(ref ws) = guard.workspace_root {
        if file_path.starts_with(ws) {
            return Ok(());
        }
    }

    if guard.watched_files.contains(&file_path) {
        return Ok(());
    }

    if guard.file_watcher.is_none() {
        let (tx, rx) = mpsc::channel::<Event>();
        let watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
            if let Ok(ev) = res {
                let _ = tx.send(ev);
            }
        })
        .map_err(|e| format!("Failed creating file watcher: {e}"))?;
        spawn_debounced_forwarder(app, rx, self_writes.inner().clone());
        guard.file_watcher = Some(watcher);
    }

    if let Some(ref mut watcher) = guard.file_watcher {
        watcher
            .watch(&file_path, RecursiveMode::NonRecursive)
            .map_err(|e| format!("Failed watching file {path}: {e}"))?;
        guard.watched_files.insert(file_path);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_self_write_suppression_window() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("note.md");
        std::fs::write(&file, "hello").unwrap();

        let tracker = SelfWriteTracker::default();
        assert!(!tracker.is_recent_self_write(&file, Duration::from_millis(500)));

        tracker.record_write(&file);
        assert!(tracker.is_recent_self_write(&file, Duration::from_millis(500)));
        assert!(!tracker.is_recent_self_write(&file, Duration::from_nanos(0)));
    }
}
