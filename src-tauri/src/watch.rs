//! Notices when another app changes or removes an open document.
//!
//! The frontend lists its open files and the versions it holds (`watch_documents`).
//! Folders are watched rather than files, because editors (and `files::atomic_write`)
//! save by renaming a new file over the old one, which ends a watch on the file itself.
//! A file-system event is only a hint: the file is hashed again, and `document-changed`
//! goes out only when its content differs from the last version this side knows of.
//! Saves record their new version here, so Downwrite's own writes never count.

use crate::files::{self, DiskDocument};
use notify_debouncer_mini::{new_debouncer, notify::{RecommendedWatcher, RecursiveMode}, DebounceEventResult, Debouncer};
use serde::{Deserialize, Serialize};
use std::{collections::{HashMap, HashSet}, path::{Path, PathBuf}, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Deserialize)]
pub struct WatchedDocument { pub path: String, pub version: Option<String> }

/// What is on disk now. `version` is None when the file is gone; `document` is None
/// when it is gone or can't be opened, and `error` then says why.
#[derive(Debug, Clone, Serialize)]
pub struct DiskChange { pub path: String, pub version: Option<String>, pub document: Option<DiskDocument>, pub error: Option<String> }

#[derive(Default)]
struct Inner {
    debouncer: Option<Debouncer<RecommendedWatcher>>,
    /// Open files and the version last known for each.
    known: HashMap<PathBuf, Option<String>>,
    folders: HashSet<PathBuf>,
}

#[derive(Default)]
pub struct Watcher(Mutex<Inner>);

/// Compares a file with the version the app holds; None when they match.
pub fn compare(path: &Path, known: Option<&str>) -> Option<DiskChange> {
    let version = match files::disk_version(path) { Ok(version) => version, Err(_) => return None };
    if version.as_deref() == known { return None }
    let (document, error) = match &version {
        None => (None, None),
        Some(_) => match files::read_document(path) { Ok(doc) => (Some(doc), None), Err(error) => (None, Some(error.message)) },
    };
    // Use the version that was actually read, in case the file changed again in between.
    let version = document.as_ref().map(|doc| Some(doc.version.clone())).unwrap_or(version);
    Some(DiskChange { path: path.to_string_lossy().into_owned(), version, document, error })
}

/// Records the version Downwrite just wrote or read, so it isn't reported as a change.
pub fn remember(app: &AppHandle, path: &Path, version: &str) {
    let state = app.state::<Watcher>();
    let mut inner = state.0.lock().unwrap();
    if let Some(known) = inner.known.get_mut(path) { *known = Some(version.to_string()); }
}

fn changed_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    // Saves hold FileAccess while they write and record their version, so a check
    // can't land between the two and mistake Downwrite's own save for another app's.
    let access = app.state::<crate::FileAccess>();
    let _guard = access.0.lock().unwrap();
    let state = app.state::<Watcher>();
    let mut inner = state.0.lock().unwrap();
    let mut targets: HashSet<PathBuf> = HashSet::new();
    for path in paths {
        if inner.known.contains_key(&path) { targets.insert(path); continue }
        // A folder-level event (FSEvents may coalesce) means anything in it may have changed.
        if inner.folders.contains(&path) { targets.extend(inner.known.keys().filter(|known| known.parent() == Some(&path)).cloned()); continue }
        if let Ok(path) = files::canonical(&path) { if inner.known.contains_key(&path) { targets.insert(path); } }
        // A removed file can't be canonicalized; match it through its folder instead.
        else if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
            if let Ok(parent) = files::canonical(parent) { let path = parent.join(name); if inner.known.contains_key(&path) { targets.insert(path); } }
        }
    }
    for path in targets {
        let known = inner.known.get(&path).cloned().flatten();
        if let Some(change) = compare(&path, known.as_deref()) {
            inner.known.insert(path, change.version.clone());
            let _ = app.emit("document-changed", change);
        }
    }
}

fn start(app: &AppHandle) -> Option<Debouncer<RecommendedWatcher>> {
    let handle = app.clone();
    new_debouncer(Duration::from_millis(250), move |result: DebounceEventResult| {
        if let Ok(events) = result { changed_paths(&handle, events.into_iter().map(|event| event.path).collect()); }
    }).map_err(|error| eprintln!("File watcher could not start: {error}")).ok()
}

/// Replaces the set of watched documents with the files open in the window.
#[tauri::command]
pub fn watch_documents(app: AppHandle, documents: Vec<WatchedDocument>) {
    let allowed = app.state::<crate::FileAccess>().0.lock().unwrap().clone();
    let state = app.state::<Watcher>();
    let mut inner = state.0.lock().unwrap();
    inner.known = documents.into_iter().map(|doc| (PathBuf::from(doc.path), doc.version)).filter(|(path, _)| allowed.contains(path)).collect();
    let wanted: HashSet<PathBuf> = inner.known.keys().filter_map(|path| path.parent().map(Path::to_path_buf)).collect();
    if inner.debouncer.is_none() && !wanted.is_empty() { inner.debouncer = start(&app); }
    let Inner { debouncer, folders, .. } = &mut *inner;
    let Some(debouncer) = debouncer else { return };
    for folder in folders.difference(&wanted) { let _ = debouncer.watcher().unwatch(folder); }
    // A folder that can't be watched (some network shares) still gets the focus check.
    folders.retain(|folder| wanted.contains(folder));
    for folder in wanted { if !folders.contains(&folder) && debouncer.watcher().watch(&folder, RecursiveMode::NonRecursive).is_ok() { folders.insert(folder); } }
}

/// Compares open documents with their files, such as when the window comes forward.
#[tauri::command]
pub async fn check_documents(app: AppHandle, documents: Vec<WatchedDocument>) -> Vec<DiskChange> {
    tauri::async_runtime::spawn_blocking(move || {
        let allowed = app.state::<crate::FileAccess>().0.lock().unwrap().clone();
        let changes: Vec<DiskChange> = documents.iter().filter(|doc| allowed.contains(Path::new(&doc.path)))
            .filter_map(|doc| compare(Path::new(&doc.path), doc.version.as_deref())).collect();
        // The watcher shouldn't report these a second time.
        let state = app.state::<Watcher>();
        let mut inner = state.0.lock().unwrap();
        for change in &changes { if let Some(known) = inner.known.get_mut(Path::new(&change.path)) { known.clone_from(&change.version); } }
        changes
    }).await.unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn compare_reports_edits_removals_and_unreadable_files() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("note.md");
        fs::write(&path, "original").unwrap();
        let doc = files::read_document(&path).unwrap();
        assert!(compare(&path, Some(&doc.version)).is_none());

        fs::write(&path, "edited elsewhere").unwrap();
        let change = compare(&path, Some(&doc.version)).unwrap();
        assert_eq!(change.document.unwrap().content, "edited elsewhere");
        assert_ne!(change.version.as_deref(), Some(doc.version.as_str()));

        fs::write(&path, [255, 254, 0]).unwrap();
        let change = compare(&path, Some(&doc.version)).unwrap();
        assert!(change.version.is_some() && change.document.is_none() && change.error.is_some());

        fs::remove_file(&path).unwrap();
        let change = compare(&path, Some(&doc.version)).unwrap();
        assert!(change.version.is_none() && change.document.is_none() && change.error.is_none());
        assert!(compare(&path, None).is_none());
    }
}
