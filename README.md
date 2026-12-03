# Downwrite

A local Markdown editor built with **Tauri 2**, **React**, **Tiptap / ProseMirror**, and **CodeMirror 6**. The page is directly editable, including GitHub Flavored Markdown tables. The editor uses established structured editing frameworks; it has no hand-built contenteditable implementation.

## Run

```sh
npm install
npm run desktop
```

Requires Node.js 22.12+ and Rust 1.90+. Install your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). On this machine, a project-local Rust toolchain is already installed under `.toolchains/`; the desktop scripts find it automatically without changing your shell or global Rust installation.

```sh
npm run desktop:build  # packaged macOS .app on the current host
npm run dev            # browser preview at http://127.0.0.1:1420
```

The packaged macOS app is `src-tauri/target/release/bundle/macos/Downwrite.app`. To package on another platform, use the platform's supported bundles, for example `npm run desktop:build -- --bundles nsis` on Windows or `--bundles deb` on Linux. The frontend and file backend are cross-platform; this initial build has been verified on Apple Silicon macOS.

## Download

Signed and notarized builds for macOS (Apple Silicon and Intel) are on the [releases page](https://github.com/adr1c-x/downwrite/releases) and the [Downwrite website](https://adr1c-x.github.io/downwrite/). Installed copies check for updates at launch.

## Write

The interface follows the host platform's conventions (`src/platform.css`): macOS gets a unified title-bar toolbar, a vibrant full-height sidebar, flat document tabs, and the system accent color; Windows 11 gets Segoe UI Variable, Mica, and tabs in the title bar with the app's own window buttons; Linux follows GNOME/libadwaita metrics. The platform is chosen at build time from `TAURI_ENV_PLATFORM`; in a development preview, add `?platform=windows` or `?platform=linux` to see another platform's appearance. Window vibrancy on macOS needs a transparent window, which uses Tauri's `macOSPrivateApi` (not permitted on the Mac App Store). The single toolbar groups document actions, undo/redo, and visual formatting, with editing mode on the right. Secondary formatting lives in the options menu. As the window narrows, additional actions move into that menu instead of shrinking the controls. Save As, Find, the shortcut reference, tab layout, and appearance are available there. In the desktop app, toolbar menus open as native system menus on macOS and Linux; on Windows they're drawn in the app to match Windows 11's WinUI menus. macOS gets a full menu bar (File, Edit, Format, View, Window, Help), built from the same definitions in `src/menus.tsx` and `src/appMenu.ts`, which replaces the toolbar's options menu. Windows and Linux have no menu bar, like modern Windows 11 and GNOME apps; the options menu and keyboard shortcuts cover everything there. Recently opened and saved files are listed under Open recent in the options menu (File › Open Recent on macOS); on Windows they also appear in the taskbar jump list, and the installer registers Downwrite for Markdown files.

macOS desktop builds use SF Symbols for toolbar, tab, menu, dialog, and table controls through `@bradleyhodges/sfsymbols` and its React SVG renderer. Icons use the original Regular-weight paths without simulated strokes. The catalogue is pinned to 7.0.4 for its established toolbar symbols; the renderer is pinned to 8.1.3 for its lightweight, unstyled entry point. The 7 catalogue was exported from an SF Symbols 7 beta snapshot. Only the selected icons are included in the app. These are SVG representations of Apple's artwork, rather than AppKit-rendered symbols with native weight, palette, or animation behavior.

The shared `@downwrite-icons` adapter is selected at build time: Tauri's `TAURI_ENV_PLATFORM=darwin` enables SF Symbols, and `windows` enables Microsoft's Fluent UI System Icons (`src/icons/fluent.tsx`, Regular style, using the 16px or 20px drawing nearest the rendered size). Linux and ordinary production web builds use Lucide. Only macOS builds include Apple's artwork. A local development preview uses the host's set. For an explicit macOS frontend build, run `TAURI_ENV_PLATFORM=darwin npm run build`. Apple licenses these system images for applications on Apple platforms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- **Visual**: directly edit the rendered page. Headings, paragraphs, bold, italic, strikethrough, inline code, code blocks, quotes, nested lists, task lists, links, image URLs, and dividers.
- **Tables**: edit cells directly. Drag a column boundary to resize it during the current edit session. Widths are not written into Markdown, recovery data, or undo history and reset when the editor reloads the document. Wide tables scroll horizontally within the table, leaving the document canvas fixed. Hover a cell for editorcn-based column and row dot menus; these insert before/after or remove the hovered column/row. Edge “+” controls append rows and columns. The Table options toolbar menu provides keyboard-accessible structural commands and cell alignment. Tab moves between cells and adds a row at the end. Enter moves to the next cell; Shift+Enter adds an inline break. Tables deliberately have one paragraph per cell and no merged cells so they remain compatible with Markdown.
- **Source**: the Markdown itself, on the same centered page as the visual editor so switching modes keeps the text in place. It is set in monospace so tables and lists line up, with Markdown syntax characters dimmed so the words come first. Spellcheck, indentation, and find/replace are available; line numbers are off by default and can be shown from the View menu on macOS or the options menu elsewhere.
- **Blocks**: type `/` at the beginning of a paragraph. Filter the block menu by typing, then use arrow keys and Enter.
- **Documents**: horizontal tabs by default, or a compact sidebar tab list. Use the tab-layout button beside the editing-mode switch, or the options menu in a narrower window, to change layouts. The preference survives restarts. New sessions start with a blank document. Word/character counts and per-document undo/redo history are available in both layouts.
- **Appearance**: light, dark, or the system theme. System fonts and native window decorations, menus, and file dialogs. No cloud account, external fonts, or analytics.

Shortcuts use ⌘ on macOS and Ctrl elsewhere, following Google Docs, Notion, and Tiptap conventions where they exist: ⌘1 / ⌘2 switch between the visual editor and Markdown source; ⌥⌘0–3 set paragraph and heading levels; ⇧⌘8 / ⇧⌘7 / ⇧⌘9 make bullet, numbered, and task lists; ⇧⌘B quotes; ⌥⌘C code blocks; ⌥⌘T inserts a table and ⇧⌘I an image; B, I, ⇧X, E, and K apply bold, italic, strikethrough, inline code, and links; ⌘G / ⇧⌘G find the next and previous match; ⌘\\ toggles sidebar tabs; ⌃Tab (or ⇧⌘] / ⇧⌘[ on macOS) moves between documents; ⌘/ opens the full reference. All shortcuts are defined once in `src/shortcuts.ts`, which also labels the menus and the reference.

## Files and recovery

Desktop Open supports multiple UTF-8 `.md`, `.markdown`, `.mdown`, and `.txt` files. Save and Save As use native system dialogs and Rust filesystem operations.

- Writes flush a temporary sibling file, then atomically replace the destination. Existing permissions are retained. On Unix, the parent directory is also flushed.
- A SHA-256 fingerprint detects external edits and deletions. A conflicting save offers a separate tab to review the disk version, Save a Copy, or an explicit replacement. Your editor contents remain intact.
- Unsaved changes prompt before closing a tab or quitting. Cancelled dialogs and failed saves keep the document open and dirty.
- A save marks only the snapshot actually written as saved; edits made while a save is in progress stay dirty.
- Documents, editing modes, tab layout, theme, and unsaved drafts recover on restart. Desktop recovery uses an atomically written `recovery.json` in Tauri's application data directory. Drafts are saved after a 300 ms pause. The footer reports recovery errors instead of claiming the draft is protected.
- Native file access is restricted to paths selected in native dialogs and paths recorded in the app's own recovery envelope. There is no broad filesystem plugin permission.
- CRLF/LF line endings and a UTF-8 BOM are retained. A 10 MB file limit keeps editing responsive. Invalid UTF-8 files are rejected.

Switching modes or opening a file does not rewrite its Markdown. Visual edits can normalize Markdown formatting, as expected for a structured editor. Front matter, raw HTML, footnotes, and math blocks are edited in Source with a read-only visual view to prevent their unsupported structure from being lost. Undo history is in-memory and starts fresh after a restart; recovered document contents remain available.

The browser preview imports local files and uses a browser save picker where supported, or downloads a Markdown copy. Atomic saves and external change checks belong to the Tauri desktop app.

## Verify

```sh
npm test                  # history, recovery migration, schema/Markdown tests
npm exec playwright install chromium
npm run test:e2e           # editing, tables, files, tabs, themes, recovery
npm run build             # TypeScript check and production frontend
cargo test --manifest-path src-tauri/Cargo.toml
```

For the project-local Rust toolchain:

```sh
RUSTUP_HOME="$PWD/.toolchains/rustup" \
CARGO_HOME="$PWD/.toolchains/cargo" \
PATH="$PWD/.toolchains/cargo/bin:$PATH" \
cargo test --manifest-path src-tauri/Cargo.toml
```

The original icon is `public/downwrite.svg`; generated desktop icons are in `src-tauri/icons/`. Regenerate with `npm run tauri -- icon public/downwrite.svg`. Windows uses `public/downwrite-windows.svg`, which fills more of the square. After regenerating, run `npm run tauri -- icon public/downwrite-windows.svg -o <temp dir>` and copy `icon.ico`, `Square*Logo.png` and `StoreLogo.png` from it into `src-tauri/icons/`.

Table controls are adapted from MIT-licensed [editorcn](https://github.com/shadcn-labs/editorcn); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). UI primitives come from [shadcn/ui Luma](https://ui.shadcn.com/docs/changelog/2026-03-luma) and Base UI.

Framework references: [Tiptap Markdown](https://tiptap.dev/docs/editor/markdown), [Tiptap tables](https://tiptap.dev/docs/editor/extensions/nodes/table), [Tauri](https://v2.tauri.app/), and [CodeMirror](https://codemirror.net/).

## License

Downwrite is released under the [MIT License](LICENSE). Third-party code and artwork keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
