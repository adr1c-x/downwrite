//! Making Downwrite the default app for Markdown files.
//!
//! macOS asks the user to confirm the change in its own dialog, so the app
//! can't take over the file type silently. Windows doesn't let apps change
//! defaults at all, so there the Default apps page of Settings opens instead.

use crate::files::FileError;

/// The system's Markdown type; `.md`, `.markdown` and `.mdown` files conform to it.
#[cfg(target_os = "macos")]
const MARKDOWN_TYPE: &str = "net.daringfireball.markdown";

/// Returns "already" if Downwrite is the default, "changed" once the user
/// confirms, or "declined" if they cancel the system's prompt. On Windows it
/// returns "opened" once the system's Default apps page is showing.
#[tauri::command]
pub async fn make_default_markdown_app() -> Result<String, FileError> {
    tauri::async_runtime::spawn_blocking(make_default).await.map_err(|e| FileError::new("runtime", e))?
}

#[cfg(target_os = "windows")]
fn make_default() -> Result<String, FileError> {
    crate::links::open("ms-settings:defaultapps").map(|_| "opened".into())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn make_default() -> Result<String, FileError> {
    Err(FileError::new("default-app", "Choose the default app for Markdown files in your system settings."))
}

#[cfg(target_os = "macos")]
fn make_default() -> Result<String, FileError> {
    use block2::RcBlock;
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSBundle, NSError, NSString, NSURL};
    use objc2_uniform_type_identifiers::UTType;
    use std::{sync::mpsc, time::Duration};

    let path = |url: &NSURL| url.URLByStandardizingPath().and_then(|url| url.path()).map(|path| path.to_string());
    let app = NSBundle::mainBundle().bundleURL();
    if !path(&app).is_some_and(|path| path.ends_with(".app")) {
        return Err(FileError::new("default-app", "Only the packaged app can be made the default. Build it with npm run desktop:build."));
    }
    let markdown = UTType::typeWithIdentifier(&NSString::from_str(MARKDOWN_TYPE))
        .ok_or_else(|| FileError::new("default-app", "macOS doesn't recognize the Markdown file type."))?;
    let workspace = NSWorkspace::sharedWorkspace();
    let is_default = || workspace.URLForApplicationToOpenContentType(&markdown).is_some_and(|current| path(&current) == path(&app));
    if is_default() { return Ok("already".into()) }

    // The handler runs on a system queue once the user answers the prompt.
    let (sender, receiver) = mpsc::channel::<Option<(String, isize, String)>>();
    let handler = RcBlock::new(move |error: *mut NSError| {
        let error = unsafe { error.as_ref() }.map(|error| (error.domain().to_string(), error.code(), error.localizedDescription().to_string()));
        let _ = sender.send(error);
    });
    workspace.setDefaultApplicationAtURL_toOpenContentType_completionHandler(&app, &markdown, Some(&handler));
    let answer = receiver.recv_timeout(Duration::from_secs(300));
    // Trust the system's actual state over the error: keeping the current app
    // comes back as an error, but not always the same one.
    if is_default() { return Ok("changed".into()) }
    match answer {
        Ok(None) | Err(_) => Ok("declined".into()),
        Ok(Some((domain, code, message))) => {
            eprintln!("Make default: {domain} {code}: {message}");
            // Keeping the current app. macOS 27.2 returns NSFileReadUnknownError
            // (256); NSUserCancelledError and userCanceledErr are the documented ones.
            let cancelled = matches!((domain.as_str(), code), ("NSCocoaErrorDomain", 3072 | 256) | ("NSOSStatusErrorDomain", -128));
            if cancelled { Ok("declined".into()) } else { Err(FileError::new("default-app", format!("{message} ({domain} {code})"))) }
        }
    }
}
