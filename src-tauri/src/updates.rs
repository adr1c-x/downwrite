//! Checking for, installing and relaunching into new versions of Downwrite.
//!
//! Releases are signed with the updater key (`plugins.updater.pubkey` in
//! `tauri.conf.json`); the updater refuses anything that key didn't sign.
//! The prompts are native dialogs. Installing is a separate command so the
//! window can save its recovery drafts between the user's yes and the relaunch.

use crate::files::{self, FileError};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The update the user agreed to install.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

const INSTALL: &str = "Install and Relaunch";
const LATER: &str = "Later";
const SKIP: &str = "Skip This Version";

/// The version the user chose to skip. Launch checks stay quiet about it;
/// a newer version, or a check from the menu, still offers an update.
fn skipped_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("skipped-update.txt"))
}

fn skipped_version(app: &tauri::AppHandle) -> Option<String> {
    fs::read_to_string(skipped_path(app)?).ok().map(|version| version.trim().to_string())
}

fn skip_version(app: &tauri::AppHandle, version: &str) {
    let Some(path) = skipped_path(app) else { return };
    if let Some(dir) = path.parent() { let _ = fs::create_dir_all(dir); }
    let _ = files::atomic_write(&path, version.as_bytes(), None, true);
}

fn message(app: &tauri::AppHandle, title: &str, text: String, kind: MessageDialogKind) {
    app.dialog().message(text).title(title).kind(kind).show(|_| {});
}

/// Checks for a new version. Returns "install" if the user chose to install
/// it, otherwise "none". `quiet` checks (at launch) only speak up when there
/// is an update they haven't skipped; a check from the menu also reports
/// "up to date" and errors, and offers skipped versions.
#[tauri::command]
pub async fn check_for_update(app: tauri::AppHandle, quiet: bool) -> Result<String, FileError> {
    let found = match app.updater() {
        Ok(updater) => updater.check().await,
        Err(error) => Err(error),
    };
    let update = match found {
        Ok(Some(update)) => update,
        Ok(None) => {
            if !quiet {
                let version = app.package_info().version.to_string();
                message(&app, "You're up to date", format!("Downwrite {version} is the newest version."), MessageDialogKind::Info);
            }
            return Ok("none".into());
        }
        Err(error) => {
            eprintln!("Update check failed: {error}");
            if !quiet { message(&app, "Couldn't check for updates", format!("Check your internet connection and try again.\n\n{error}"), MessageDialogKind::Warning) }
            return Ok("none".into());
        }
    };

    if quiet && skipped_version(&app).as_deref() == Some(update.version.as_str()) { return Ok("none".into()) }

    let mut text = format!("Downwrite {} is available. You have {}.", update.version, update.current_version);
    if let Some(notes) = update.body.as_deref().map(str::trim).filter(|notes| !notes.is_empty()) {
        text.push_str("\n\n");
        text.push_str(notes);
    }
    let dialog = app.dialog().message(text).title("A new version of Downwrite is available").kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::YesNoCancelCustom(INSTALL.into(), LATER.into(), SKIP.into()));
    let choice = tauri::async_runtime::spawn_blocking(move || dialog.blocking_show_with_result()).await.map_err(|e| FileError::new("runtime", e))?;
    match choice {
        MessageDialogResult::Yes => {}
        MessageDialogResult::Custom(label) if label == INSTALL => {}
        MessageDialogResult::Custom(label) if label == SKIP => { skip_version(&app, &update.version); return Ok("none".into()) }
        // Later, or the dialog was closed.
        _ => return Ok("none".into()),
    }
    *app.state::<PendingUpdate>().0.lock().unwrap() = Some(update);
    Ok("install".into())
}

/// Downloads and installs the update chosen in `check_for_update`, then
/// relaunches. On Windows the installer closes Downwrite itself.
#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> Result<(), FileError> {
    let update = app.state::<PendingUpdate>().0.lock().unwrap().take()
        .ok_or_else(|| FileError::new("update", "There's no update to install. Check for updates again."))?;
    update.download_and_install(|_, _| {}, || {}).await
        .map_err(|error| FileError::new("update", format!("The update couldn't be installed. {error}")))?;
    app.restart();
}
