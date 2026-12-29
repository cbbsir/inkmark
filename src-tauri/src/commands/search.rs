use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

use crate::commands::fs::{is_ignored_entry, is_markdown_file};

const MAX_RESULTS: usize = 500;
const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub file_name: String,
    pub line_number: usize,
    pub line_text: String,
    pub match_start: usize,
    pub match_end: usize,
}

pub fn search_workspace_impl(
    root: &Path,
    query: &str,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    if query.is_empty() {
        return Ok(Vec::new());
    }
    if !root.is_dir() {
        return Err(format!("Search root is not a directory: {}", root.display()));
    }

    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };

    let mut matches = Vec::new();
    let walker = WalkDir::new(root).into_iter().filter_entry(|e| {
        if e.depth() == 0 {
            return true;
        }
        let name = e.file_name().to_string_lossy();
        !is_ignored_entry(&name)
    });

    for entry in walker.flatten() {
        if matches.len() >= MAX_RESULTS {
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if !is_markdown_file(path) {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if meta.len() > MAX_FILE_BYTES {
                continue;
            }
        }
        let Ok(content) = fs::read_to_string(path) else {
            continue;
        };

        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let path_str = path.to_string_lossy().into_owned();

        for (idx, line) in content.lines().enumerate() {
            let haystack = if case_sensitive {
                line.to_string()
            } else {
                line.to_lowercase()
            };

            if let Some(byte_pos) = haystack.find(&needle) {
                let char_start = haystack[..byte_pos].chars().count();
                let char_len = needle.chars().count();
                matches.push(SearchMatch {
                    path: path_str.clone(),
                    file_name: file_name.clone(),
                    line_number: idx + 1,
                    line_text: line.chars().take(240).collect(),
                    match_start: char_start,
                    match_end: char_start + char_len,
                });
                if matches.len() >= MAX_RESULTS {
                    break;
                }
            }
        }
    }

    Ok(matches)
}

#[tauri::command]
pub fn search_workspace(
    root: String,
    query: String,
    case_sensitive: bool,
) -> Result<Vec<SearchMatch>, String> {
    search_workspace_impl(Path::new(&root), &query, case_sensitive)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_search_workspace_case_sensitivity_and_line_numbers() {
        let dir = tempdir().unwrap();
        fs::write(
            dir.path().join("doc1.md"),
            "# Title\nHello Typora\nMdEditor rocks\n",
        )
        .unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();
        fs::write(dir.path().join(".git/leak.md"), "Hello Typora").unwrap();

        let insensitive = search_workspace_impl(dir.path(), "typora", false).unwrap();
        assert_eq!(insensitive.len(), 1);
        assert_eq!(insensitive[0].line_number, 2);
        assert_eq!(insensitive[0].match_start, 6);
        assert_eq!(insensitive[0].match_end, 12);

        let sensitive = search_workspace_impl(dir.path(), "typora", true).unwrap();
        assert_eq!(sensitive.len(), 0);
    }
}
