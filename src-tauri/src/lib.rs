mod default_app;
mod files;
mod links;
mod menu;
mod recent;
mod updates;
mod watch;
use files::{DiskDocument, FileError};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub(crate) struct FileAccess(Mutex<HashSet<PathBuf>>);

/// Files opened from outside the app (Explorer, the jump list, Finder, the Dock)
/// before the window has restored its session. Once the window takes them,
/// later files go straight to it as `open-files` events.
#[derive(Default)]
struct LaunchFiles(Mutex<(Vec<PathBuf>, bool)>);

#[derive(Clone, Serialize)]
struct OpenedFiles { documents: Vec<DiskDocument>, errors: Vec<String> }

fn launch_paths(args: &[String], cwd: &Path) -> Vec<PathBuf> {
    args.iter().skip(1).filter(|arg| !arg.starts_with('-')).map(|arg| cwd.join(arg)).filter(|path| path.is_file()).collect()
}

/// Opens files the user chose outside the app, such as from Explorer.
fn open_paths(app: &tauri::AppHandle, paths: Vec<PathBuf>) -> OpenedFiles {
    let mut opened = OpenedFiles { documents: vec![], errors: vec![] };
    for path in paths {
        match files::canonical(&path).map_err(FileError::from).and_then(|path| files::read_document(&path).map(|doc| (path, doc))) {
            Ok((path, document)) => {
                app.state::<FileAccess>().0.lock().unwrap().insert(path.clone());
                recent::add(app, &path);
                opened.documents.push(document);
            }
            Err(error) => opened.errors.push(format!("{}: {}", path.file_name().unwrap_or_default().to_string_lossy(), error.message)),
        }
    }
    opened
}

#[tauri::command]
async fn take_launch_files(app: tauri::AppHandle) -> Result<OpenedFiles, FileError> {
    let paths = {
        let state = app.state::<LaunchFiles>();
        let mut launch = state.0.lock().unwrap();
        launch.1 = true;
        std::mem::take(&mut launch.0)
    };
    tauri::async_runtime::spawn_blocking(move || open_paths(&app, paths)).await.map_err(|e| FileError::new("runtime", e))
}

/// Brings the window forward and opens files the system handed to Downwrite,
/// or queues them if the window hasn't taken its launch files yet.
fn open_from_system(app: &tauri::AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() { return }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    {
        let state = app.state::<LaunchFiles>();
        let mut launch = state.0.lock().unwrap();
        if !launch.1 { launch.0.extend(paths); return }
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || { let opened = open_paths(&app, paths); let _ = app.emit("open-files", opened); });
}

fn authorized(app: &tauri::AppHandle, path: &str) -> Result<PathBuf, FileError> {
    let path = PathBuf::from(path);
    if !app.state::<FileAccess>().0.lock().unwrap().contains(&path) {
        return Err(FileError::new("permission", "Open this file through the file dialog before accessing it."));
    }
    Ok(path)
}

#[tauri::command]
async fn open_documents(app: tauri::AppHandle) -> Result<Vec<DiskDocument>, FileError> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(paths) = app.dialog().file().add_filter("Markdown & text", &["md", "markdown", "mdown", "txt"]).blocking_pick_files() else { return Ok(vec![]) };
        let mut documents = vec![];
        for selection in paths {
            let path = selection.into_path().map_err(|e| FileError::new("path", e))?;
            let path = files::canonical(path)?;
            documents.push(files::read_document(&path)?);
            app.state::<FileAccess>().0.lock().unwrap().insert(path.clone());
            recent::add(&app, &path);
        }
        Ok(documents)
    }).await.map_err(|e| FileError::new("runtime", e))?
}

#[tauri::command]
async fn reload_document(app: tauri::AppHandle, path: String) -> Result<DiskDocument, FileError> {
    let path = authorized(&app, &path)?;
    tauri::async_runtime::spawn_blocking(move || files::read_document(&path)).await.map_err(|e| FileError::new("runtime", e))?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn save_document(app: tauri::AppHandle, path: Option<String>, name: String, content: String, expected_version: Option<String>, line_ending: String, bom: bool, save_as: bool, force: bool) -> Result<Option<DiskDocument>, FileError> {
    tauri::async_runtime::spawn_blocking(move || {
        let (path, expected, force) = if save_as || path.is_none() {
            let Some(selection) = app.dialog().file().set_file_name(&name).add_filter("Markdown", &["md"]).blocking_save_file() else { return Ok(None) };
            let path = files::normalize_destination(selection.into_path().map_err(|e| FileError::new("path", e))?)?;
            let expected = files::disk_version(&path)?;
            app.state::<FileAccess>().0.lock().unwrap().insert(path.clone());
            (path, expected, false)
        } else { (authorized(&app, &path.unwrap())?, expected_version, force) };
        let saved = {
            // Serialize writes from overlapping keyboard/menu saves.
            let state = app.state::<FileAccess>();
            let _guard = state.0.lock().unwrap();
            let saved = files::write_document(&path, &content, expected.as_deref(), force, &line_ending, bom)?;
            watch::remember(&app, &path, &saved.version);
            saved
        };
        recent::add(&app, &path);
        Ok(Some(saved))
    }).await.map_err(|e| FileError::new("runtime", e))?
}

#[derive(Serialize, Deserialize)]
struct Recovery { session: String, allowed_paths: HashSet<PathBuf> }
fn recovery_path(app: &tauri::AppHandle) -> Result<PathBuf, FileError> {
    let dir = app.path().app_data_dir().map_err(|e| FileError::new("path", e))?;
    fs::create_dir_all(&dir)?;
    let path = dir.join("recovery.json");
    Ok(path)
}

#[tauri::command]
async fn load_session(app: tauri::AppHandle) -> Result<Option<String>, FileError> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = recovery_path(&app)?;
        if !path.exists() { return Ok(None) }
        let recovery: Recovery = serde_json::from_slice(&fs::read(path)?).map_err(|e| FileError::new("recovery", e))?;
        // Earlier versions stored verbatim Windows paths (\\?\C:\…); keep both forms allowed.
        let ordinary: Vec<PathBuf> = recovery.allowed_paths.iter().filter_map(|path| files::canonical(path).ok()).collect();
        app.state::<FileAccess>().0.lock().unwrap().extend(recovery.allowed_paths.into_iter().chain(ordinary));
        Ok(Some(recovery.session))
    }).await.map_err(|e| FileError::new("runtime", e))?
}

#[tauri::command]
async fn save_session(app: tauri::AppHandle, content: String) -> Result<(), FileError> {
    tauri::async_runtime::spawn_blocking(move || {
        if content.len() > 50 * 1024 * 1024 { return Err(FileError::new("size", "The recovery session is too large. Save and close some documents.")); }
        serde_json::from_str::<serde_json::Value>(&content).map_err(|e| FileError::new("recovery", e))?;
        let state = app.state::<FileAccess>();
        let paths = state.0.lock().unwrap();
        let recovery = Recovery { session: content, allowed_paths: paths.clone() };
        let path = recovery_path(&app)?;
        let bytes = serde_json::to_vec(&recovery).map_err(|e| FileError::new("recovery", e))?;
        files::atomic_write(&path, &bytes, None, true)
    }).await.map_err(|e| FileError::new("runtime", e))?
}

pub fn run() {
    let context = tauri::generate_context!();
    // The installer's Start menu shortcut carries the bundle identifier as its
    // app ID. Windows groups taskbar buttons, pins and jump list recent files
    // by app ID, so the process declares the same one; without it, files
    // added to the jump list go to an ID derived from the exe path instead.
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let id: Vec<u16> = std::ffi::OsStr::new(&context.config().identifier).encode_wide().chain([0]).collect();
        unsafe { windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(id.as_ptr()) };
    }
    tauri::Builder::default()
        // Opening a file from Explorer or the jump list while Downwrite is running
        // starts a second process; it hands its files to this one and exits.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            open_from_system(app, launch_paths(&args, Path::new(&cwd)));
        }))
        .manage(FileAccess::default())
        .manage(watch::Watcher::default())
        .manage(recent::Recent::default())
        .manage(LaunchFiles(Mutex::new((launch_paths(&std::env::args().collect::<Vec<_>>(), &std::env::current_dir().unwrap_or_default()), false))))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::PendingUpdate::default())
        .setup(|app| { recent::load(app.handle()); Ok(()) })
        .invoke_handler(tauri::generate_handler![open_documents, save_document, reload_document, load_session, save_session, take_launch_files, default_app::make_default_markdown_app, links::open_project_link, updates::check_for_update, updates::install_update, recent::recent_files, recent::open_recent, recent::clear_recent, menu::set_app_menu, menu::popup_menu, watch::watch_documents, watch::check_documents])
        .on_menu_event(|app, event| { let _ = app.emit("menu-action", event.id().as_ref()); })
        .build(context)
        .expect("Downwrite could not start")
        .run(|_app, _event| {
            // macOS delivers files from Finder (double-click, Open With) and
            // the Dock icon as an Apple Event, not as launch arguments.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                open_from_system(_app, urls.into_iter().filter_map(|url| url.to_file_path().ok()).collect());
            }
        });
}
