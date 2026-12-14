# Contributing to Downwrite

Bug reports and pull requests are welcome. For a bug, the most useful thing is a Markdown file (or a few lines of one) that shows the problem, plus your platform. Report it in [Issues](https://github.com/adr1c-x/downwrite/issues).

## Setup

You need Node.js 22.12 or later, Rust 1.90 or later, and your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run desktop          # run the desktop app in development mode
npm run dev              # browser preview at http://127.0.0.1:1420
npm run desktop:build    # package an app for this platform
```

The browser preview is the quickest way to work on the editor itself. It imports local files and saves through the browser's save picker or a download; atomic saves and external-change checks only exist in the desktop app. Add `?platform=windows` or `?platform=linux` to the preview URL to see another platform's interface.

`npm run desktop:build` makes a macOS `.app` at `src-tauri/target/release/bundle/macos/Downwrite.app`. On other platforms, pick a bundle: `npm run desktop:build -- --bundles nsis` on Windows, `--bundles deb` on Linux.

## Tests

```sh
npm test                                  # unit tests (Vitest)
npm exec playwright install chromium      # once
npm run test:e2e                          # editing, tables, files, tabs, themes, recovery (Playwright)
npm run build                             # TypeScript check and production build
cargo test --manifest-path src-tauri/Cargo.toml
```

## How it's put together

- **`src-tauri/`** is the Rust backend. It opens and saves files, keeps the recovery file, and builds the native menus (`src-tauri/src/menu.rs`). File access is limited to paths picked in native dialogs and paths in the app's own recovery file; there's no general filesystem permission.
- **`src/`** is the React frontend. The visual editor is Tiptap on ProseMirror, and source mode is CodeMirror 6.
- **Menus and shortcuts** are defined once: menus in `src/menus.tsx` and `src/appMenu.ts`, shortcuts in `src/shortcuts.ts`. The same definitions build the native macOS menu bar, the toolbar menus and the in-app shortcut reference.
- **Settings** are defined in `src/settings.ts`, kept in the recovery session, and edited in `src/SettingsDialog.tsx`. Focus mode's typewriter scrolling and fade are in `src/focus.ts`; the fade is a CSS mask on the editor's scroll container, so it changes only how text is painted.
- **Platform styling** lives in `src/platform.css` and the platform files `src-tauri/tauri.*.conf.json`, which are merged over `tauri.conf.json` (arrays are replaced, not merged). The platform is chosen at build time from `TAURI_ENV_PLATFORM`. On macOS the window is transparent for vibrancy, which uses Tauri's `macOSPrivateApi` and rules out the Mac App Store.
- **Icons** go through the `@downwrite-icons` adapter, chosen at build time: SF Symbols for macOS builds, [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) for Windows (`src/icons/fluent.tsx`), and Lucide for Linux and plain web builds. Only macOS builds include Apple's artwork, which Apple licenses for apps on its platforms. The SF Symbols packages are pinned (catalogue 7.0.4, renderer 8.1.3). To build the macOS frontend explicitly, run `TAURI_ENV_PLATFORM=darwin npm run build`.

## Files and recovery

- Saves write a temporary file next to the destination, flush it and atomically replace the original, keeping its permissions. On Unix the parent directory is flushed too.
- A SHA-256 fingerprint detects outside edits and deletions. A conflicting save offers to review the disk version in a new tab, save a copy, or replace it.
- Only the snapshot actually written is marked saved, so edits made during a save stay unsaved.
- Open documents, modes, layout, theme and drafts are kept in `recovery.json` in Tauri's app data directory, written atomically 300 ms after typing stops. If recovery fails, the footer says so.
- Files must be UTF-8 and under 10 MB. CRLF or LF line endings and a byte-order mark are preserved.
- Visual edits can normalize Markdown formatting. Front matter, raw HTML, footnotes and `\( \)` math can't survive the visual editor, so files with them open read-only in Visual with a banner until the user chooses to edit anyway.
- Undo history is per document and in memory only; it starts fresh after a restart.
- Tables have one paragraph per cell and no merged cells, so they stay valid Markdown. Column widths set by dragging last only for the editing session and are never written to the file.

## App icon

The icon is a lit render: an orange tile with a raised cream corner mark (⌟). The 1024px masters are `src-tauri/icons/source/icon-macos.png` (macOS grid, also used for Linux) and `icon-windows.png` (fills more of the square, with smaller corners). Regenerate the desktop icons with:

```sh
npm run tauri -- icon src-tauri/icons/source/icon-macos.png
```

Then run `npm run tauri -- icon src-tauri/icons/source/icon-windows.png -o <temp dir>` and copy `icon.ico`, `Square*Logo.png` and `StoreLogo.png` from it into `src-tauri/icons/`.

On macOS 26 the app uses a Liquid Glass version, `src-tauri/icons/AppIcon.icon` (an Icon Composer document), compiled into `src-tauri/icons/Assets.car` and named by `CFBundleIconName` in `src-tauri/Info.plist`. After changing it, recompile with Xcode 26 or later:

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun actool src-tauri/icons/AppIcon.icon --compile <temp dir> --platform macosx --minimum-deployment-target 10.13 --app-icon AppIcon --output-partial-info-plist <temp dir>/partial.plist
```

and copy `Assets.car` from it into `src-tauri/icons/`. `public/downwrite.svg` (also `docs/downwrite.svg`) is the flat version for favicons, and `public/downwrite.png` is a 256px copy of the macOS master for the About tab.

## README screenshots

`docs/screenshot-light.png` and `docs/screenshot-dark.png` come from the browser preview, framed as a macOS window. With `npm run dev` running, regenerate both with:

```sh
node scripts/readme-screenshot.mjs
```
