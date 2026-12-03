//! Native menus described by the frontend (src/menus.tsx).
//!
//! Menus are built here rather than through Tauri's JavaScript menu API: its
//! popup command holds the webview's resource table while the menu is open,
//! and choosing an item needs that table, which deadlocks on macOS. Choices
//! are reported to the frontend as `menu-action` events carrying the item id.

use serde::Deserialize;
use tauri::menu::{AboutMetadata, CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, LogicalPosition, Runtime, Window};

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MenuSpec {
    Item { id: String, label: String, accelerator: Option<String>, enabled: bool, checked: Option<bool> },
    Separator,
    Submenu { label: String, items: Vec<MenuSpec>, role: Option<String> },
    Native { item: String },
}

type Items<R> = Vec<Box<dyn IsMenuItem<R>>>;

fn build<R: Runtime>(app: &AppHandle<R>, specs: &[MenuSpec]) -> tauri::Result<Items<R>> {
    let name = app.package_info().name.clone();
    let mut items: Items<R> = Vec::new();
    for spec in specs {
        match spec {
            MenuSpec::Item { id, label, accelerator, enabled, checked: Some(checked) } =>
                items.push(Box::new(CheckMenuItem::with_id(app, id, label, *enabled, *checked, accelerator.as_deref())?)),
            MenuSpec::Item { id, label, accelerator, enabled, checked: None } =>
                items.push(Box::new(MenuItem::with_id(app, id, label, *enabled, accelerator.as_deref())?)),
            MenuSpec::Separator => items.push(Box::new(PredefinedMenuItem::separator(app)?)),
            MenuSpec::Submenu { label, items: children, role } => {
                let children = build(app, children)?;
                let refs: Vec<&dyn IsMenuItem<R>> = children.iter().map(|item| item.as_ref()).collect();
                let submenu = Submenu::with_items(app, label, true, &refs)?;
                #[cfg(target_os = "macos")]
                match role.as_deref() {
                    Some("window") => submenu.set_as_windows_menu_for_nsapp()?,
                    Some("help") => submenu.set_as_help_menu_for_nsapp()?,
                    _ => {}
                }
                #[cfg(not(target_os = "macos"))]
                let _ = role;
                items.push(Box::new(submenu));
            }
            MenuSpec::Native { item } => items.push(Box::new(match item.as_str() {
                "About" => PredefinedMenuItem::about(app, Some(&format!("About {name}")), Some(AboutMetadata { name: Some(name.clone()), ..Default::default() }))?,
                "Services" => PredefinedMenuItem::services(app, None)?,
                "Hide" => PredefinedMenuItem::hide(app, Some(&format!("Hide {name}")))?,
                "HideOthers" => PredefinedMenuItem::hide_others(app, None)?,
                "ShowAll" => PredefinedMenuItem::show_all(app, None)?,
                "Cut" => PredefinedMenuItem::cut(app, None)?,
                "Copy" => PredefinedMenuItem::copy(app, None)?,
                "Paste" => PredefinedMenuItem::paste(app, None)?,
                "SelectAll" => PredefinedMenuItem::select_all(app, None)?,
                "Fullscreen" => PredefinedMenuItem::fullscreen(app, None)?,
                "Minimize" => PredefinedMenuItem::minimize(app, None)?,
                "Maximize" => PredefinedMenuItem::maximize(app, None)?,
                "BringAllToFront" => PredefinedMenuItem::bring_all_to_front(app, None)?,
                _ => continue,
            })),
        }
    }
    Ok(items)
}

fn menu<R: Runtime>(app: &AppHandle<R>, specs: &[MenuSpec]) -> tauri::Result<Menu<R>> {
    let items = build(app, specs)?;
    let refs: Vec<&dyn IsMenuItem<R>> = items.iter().map(|item| item.as_ref()).collect();
    Menu::with_items(app, &refs)
}

#[tauri::command]
pub async fn set_app_menu<R: Runtime>(app: AppHandle<R>, items: Vec<MenuSpec>) -> Result<(), String> {
    let menu = menu(&app, &items).map_err(|e| e.to_string())?;
    app.set_menu(menu).map(|_| ()).map_err(|e| e.to_string())
}

/// Shows a context menu at a point in the window's logical coordinates and
/// returns once it closes. On Windows, `right` aligns the menu's trailing edge
/// to that x coordinate instead, as Windows 11 "⋯" menus do.
#[tauri::command]
pub async fn popup_menu<R: Runtime>(app: AppHandle<R>, window: Window<R>, items: Vec<MenuSpec>, x: f64, y: f64, right: Option<f64>) -> Result<(), String> {
    let menu = menu(&app, &items).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if let Some(right) = right {
        return windows_popup::popup_right_aligned(&app, &window, &menu, right, y).map_err(|e| e.to_string());
    }
    #[cfg(not(windows))]
    let _ = right;
    window.popup_menu_at(&menu, LogicalPosition::new(x, y)).map_err(|e| e.to_string())
}

/// Tauri's popup always passes TPM_LEFTALIGN, so a right-aligned menu calls
/// TrackPopupMenu directly and reports the choice the way `on_menu_event` does.
#[cfg(windows)]
mod windows_popup {
    use tauri::menu::{ContextMenu, Menu, MenuItemKind};
    use tauri::{AppHandle, Emitter, Runtime, Window};
    use windows_sys::Win32::Foundation::POINT;
    use windows_sys::Win32::Graphics::Gdi::ClientToScreen;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetMenuItemID, GetSubMenu, SetForegroundWindow, TrackPopupMenu, HMENU, TPM_RETURNCMD, TPM_RIGHTALIGN};

    /// Item ids by menu position, which matches the HMENU's positions.
    enum Entry { Id(String), Submenu(Vec<Entry>) }

    fn entries<R: Runtime>(items: Vec<MenuItemKind<R>>) -> tauri::Result<Vec<Entry>> {
        items.into_iter().map(|item| Ok(match item {
            MenuItemKind::Submenu(submenu) => Entry::Submenu(entries(submenu.items()?)?),
            item => Entry::Id(item.id().0.clone()),
        })).collect()
    }

    unsafe fn find(hmenu: HMENU, entries: &[Entry], command: u32) -> Option<&str> {
        entries.iter().enumerate().find_map(|(position, entry)| match entry {
            Entry::Id(id) => (GetMenuItemID(hmenu, position as i32) == command).then_some(id.as_str()),
            Entry::Submenu(children) => find(GetSubMenu(hmenu, position as i32), children, command),
        })
    }

    pub fn popup_right_aligned<R: Runtime>(app: &AppHandle<R>, window: &Window<R>, menu: &Menu<R>, right: f64, y: f64) -> tauri::Result<()> {
        let entries = entries(menu.items()?)?;
        let hmenu = menu.hpopupmenu()?;
        let hwnd = window.hwnd()?.0 as isize;
        let scale = window.scale_factor()?;
        let (sender, receiver) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || unsafe {
            let hwnd = hwnd as _;
            let mut point = POINT { x: (right * scale).round() as i32, y: (y * scale).round() as i32 };
            ClientToScreen(hwnd, &mut point);
            SetForegroundWindow(hwnd);
            let command = TrackPopupMenu(hmenu as _, TPM_RIGHTALIGN | TPM_RETURNCMD, point.x, point.y, 0, hwnd, std::ptr::null());
            let _ = sender.send(command as u32);
        })?;
        let command = receiver.recv().unwrap_or(0);
        if command != 0 {
            if let Some(id) = unsafe { find(hmenu as _, &entries, command) } {
                app.emit("menu-action", id)?;
            }
        }
        Ok(())
    }
}
