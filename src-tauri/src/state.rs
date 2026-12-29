use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::RecommendedWatcher;

/// Directories authorized for read-only asset access via `inkmark-local://`.
#[derive(Default)]
pub struct AllowedRoots(pub Mutex<HashSet<PathBuf>>);

impl AllowedRoots {
    pub fn allow_dir(&self, dir: &Path) {
        let canonical = std::fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
        if let Ok(mut set) = self.0.lock() {
            set.insert(canonical);
        }
    }

    pub fn allow_file_parent(&self, file_path: &Path) {
        if let Some(parent) = file_path.parent() {
            self.allow_dir(parent);
        }
    }

    pub fn is_allowed(&self, target: &Path) -> bool {
        let canonical = match std::fs::canonicalize(target) {
            Ok(p) => p,
            Err(_) => return false,
        };
        if let Ok(set) = self.0.lock() {
            return set.iter().any(|root| canonical.starts_with(root));
        }
        false
    }
}

/// Files opened during cold-start (macOS RunEvent::Opened or CLI args).
#[derive(Default)]
pub struct InitialFiles(pub Mutex<Vec<String>>);

/// Tracks recent writes initiated by MdEditor itself to suppress watcher echoes.
#[derive(Clone, Default)]
pub struct SelfWriteTracker {
    entries: Arc<Mutex<HashMap<PathBuf, Instant>>>,
}

impl SelfWriteTracker {
    pub fn record_write(&self, path: &Path) {
        let now = Instant::now();
        let canonical = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        if let Ok(mut map) = self.entries.lock() {
            map.insert(canonical, now);
            map.insert(path.to_path_buf(), now);
            // Prune stale entries older than 5 seconds
            map.retain(|_, ts| now.duration_since(*ts) < Duration::from_secs(5));
        }
    }

    pub fn is_recent_self_write(&self, path: &Path, window: Duration) -> bool {
        let now = Instant::now();
        let canonical = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        if let Ok(map) = self.entries.lock() {
            if let Some(ts) = map.get(&canonical).or_else(|| map.get(path)) {
                return now.duration_since(*ts) <= window;
            }
        }
        false
    }
}

pub struct ActiveWatchers {
    pub workspace_watcher: Option<RecommendedWatcher>,
    pub workspace_root: Option<PathBuf>,
    pub file_watcher: Option<RecommendedWatcher>,
    pub watched_files: HashSet<PathBuf>,
}

impl Default for ActiveWatchers {
    fn default() -> Self {
        Self {
            workspace_watcher: None,
            workspace_root: None,
            file_watcher: None,
            watched_files: HashSet::new(),
        }
    }
}

#[derive(Default)]
pub struct WatcherState(pub Mutex<ActiveWatchers>);
