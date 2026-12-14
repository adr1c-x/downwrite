; Hooks for Tauri's NSIS installer (bundle.windows.nsis.installerHooks).
; Tauri includes this file near the top of its template, before the pages are defined.

; The finish page's "Create desktop shortcut" box starts unchecked: putting an icon
; on someone's desktop should be their choice. Tauri reuses the Modern UI "show readme"
; checkbox for it, so this is the standard MUI2 define for that box.
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
