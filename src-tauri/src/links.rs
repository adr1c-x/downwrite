//! Opening Downwrite's web pages, and system settings pages, in other apps.
//!
//! The frontend names a page rather than passing a URL, so the webview can't
//! ask the system to open anything else.

use crate::files::FileError;

/// Pages linked from Settings > About.
#[tauri::command]
pub fn open_project_link(page: String) -> Result<(), FileError> {
    let url = match page.as_str() {
        "website" => "https://adr1c-x.github.io/downwrite/",
        "source" => "https://github.com/adr1c-x/downwrite",
        "releases" => "https://github.com/adr1c-x/downwrite/releases",
        "license" => "https://github.com/adr1c-x/downwrite/blob/main/LICENSE",
        _ => return Err(FileError::new("link", format!("Unknown page: {page}"))),
    };
    open(url)
}

/// Hands a URL to the app the system uses for it.
#[cfg(target_os = "windows")]
pub fn open(target: &str) -> Result<(), FileError> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let wide = |text: &str| std::ffi::OsStr::new(text).encode_wide().chain([0]).collect::<Vec<u16>>();
    let (verb, target) = (wide("open"), wide(target));
    let result = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    // ShellExecute reports success with a value above 32.
    if result as isize > 32 { Ok(()) } else { Err(FileError::new("link", "Windows couldn't open the page.")) }
}

#[cfg(not(target_os = "windows"))]
pub fn open(target: &str) -> Result<(), FileError> {
    let program = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(program).arg(target).spawn().map(|_| ()).map_err(|error| FileError::new("link", error))
}
