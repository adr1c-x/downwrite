//! Recently opened and saved files, newest first.
//!
//! The list is kept here rather than in the frontend because reopening a file
//! skips the file dialog: only paths the user chose through a dialog, or opened
//! with Downwrite from the system, are ever added, so the list is also an
//! allowlist. On Windows each file also goes to the taskbar jump list.

use crate::files::{self, DiskDocument, FileError};
use crate::FileAccess;
use serde::Serialize;
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager};

const LIMIT: usize = 10;

#[derive(Default)]
pub struct Recent(Mutex<Vec<PathBuf>>);

#[derive(Clone, Serialize)]
pub struct RecentFile { path: String, name: String }

fn store(app: &AppHandle) -> Result<PathBuf, FileError> {
    let dir = app.path().app_data_dir().map_err(|e| FileError::new("path", e))?;
    fs::create_dir_all(&dir)?;
    Ok(dir.join("recent.json"))
}

pub fn load(app: &AppHandle) {
    let paths: Vec<PathBuf> = store(app).ok()
        .and_then(|path| fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let mut list: Vec<PathBuf> = vec![];
    for path in paths {
        // Earlier lists stored verbatim Windows paths (\\?\C:\…).
        let path = files::canonical(&path).unwrap_or(path);
        if !list.contains(&path) { list.push(path); }
    }
    list.truncate(LIMIT);
    *app.state::<Recent>().0.lock().unwrap() = list;
}

fn listing(paths: &[PathBuf]) -> Vec<RecentFile> {
    paths.iter().map(|path| RecentFile {
        path: path.to_string_lossy().into_owned(),
        name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
    }).collect()
}

/// Saves the list and tells the frontend, which rebuilds its menus.
fn changed(app: &AppHandle, paths: &[PathBuf]) {
    if let Ok(path) = store(app) {
        if let Ok(bytes) = serde_json::to_vec(paths) { let _ = files::atomic_write(&path, &bytes, None, true); }
    }
    let _ = app.emit("recent-changed", listing(paths));
}

/// Moves a file the user opened or saved to the top of the list.
pub fn add(app: &AppHandle, path: &Path) {
    let paths = {
        let state = app.state::<Recent>();
        let mut paths = state.0.lock().unwrap();
        paths.retain(|existing| existing != path);
        paths.insert(0, path.to_path_buf());
        paths.truncate(LIMIT);
        paths.clone()
    };
    changed(app, &paths);
    #[cfg(windows)]
    jump_list::add(path);
}

fn remove(app: &AppHandle, path: &Path) {
    let paths = {
        let state = app.state::<Recent>();
        let mut paths = state.0.lock().unwrap();
        paths.retain(|existing| existing != path);
        paths.clone()
    };
    changed(app, &paths);
}

#[tauri::command]
pub fn recent_files(app: AppHandle) -> Vec<RecentFile> {
    listing(&app.state::<Recent>().0.lock().unwrap())
}

#[tauri::command]
pub async fn open_recent(app: AppHandle, path: String) -> Result<DiskDocument, FileError> {
    let path = PathBuf::from(path);
    if !app.state::<Recent>().0.lock().unwrap().contains(&path) {
        return Err(FileError::new("permission", "This file is not in the recent files list."));
    }
    tauri::async_runtime::spawn_blocking(move || match files::read_document(&path) {
        Ok(document) => {
            app.state::<FileAccess>().0.lock().unwrap().insert(path.clone());
            add(&app, &path);
            Ok(document)
        }
        Err(error) => {
            // A file that has gone away leaves the list, as in other Windows and macOS apps.
            if !path.exists() {
                remove(&app, &path);
                return Err(FileError::new("missing", format!("{} could not be found. It may have been moved, renamed or deleted.", path.file_name().unwrap_or_default().to_string_lossy())));
            }
            Err(error)
        }
    }).await.map_err(|e| FileError::new("runtime", e))?
}

#[tauri::command]
pub fn clear_recent(app: AppHandle) {
    // The jump list keeps its entries: SHAddToRecentDocs with no path would clear
    // every app's recent items, not just Downwrite's. People remove jump list
    // entries there with "Remove from this list".
    app.state::<Recent>().0.lock().unwrap().clear();
    changed(&app, &[]);
}

/// The taskbar and Start menu "Recent" list. Windows shows it only for file
/// types the app is registered to open, which the installer does for Markdown
/// (`fileAssociations` in tauri.windows.conf.json).
#[cfg(windows)]
mod jump_list {
    use std::{os::windows::ffi::OsStrExt, path::Path};
    use windows_sys::Win32::UI::Shell::{SHAddToRecentDocs, SHARD_PATHW};

    pub fn add(path: &Path) {
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
        unsafe { SHAddToRecentDocs(SHARD_PATHW as u32, wide.as_ptr().cast()) };
    }
}
