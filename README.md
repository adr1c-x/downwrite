<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" height="128" alt="Downwrite icon">
</p>

<h1 align="center">Downwrite</h1>

<p align="center">
  A Markdown editor where the visual view is the document, not a preview.<br>
  Open a <code>.md</code> file, click anywhere and type. It saves plain Markdown back to disk.
</p>

<p align="center">
  <a href="https://github.com/adr1c-x/downwrite/releases/latest/download/Downwrite.dmg"><b>Download for macOS</b></a>
  ·
  <a href="https://github.com/adr1c-x/downwrite/releases/latest/download/Downwrite-Setup.exe"><b>Download for Windows</b></a>
  ·
  <a href="https://adr1c-x.github.io/downwrite/">Website</a>
  ·
  <a href="https://github.com/adr1c-x/downwrite/releases">All releases</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
    <img src="docs/screenshot-light.png" width="840" alt="Downwrite on macOS, editing a trip plan with headings, a task list and a table in the visual editor">
  </picture>
</p>

Most Markdown editors give you a "live" preview you can look at but not touch, or a knowledge tool with a vault, a graph view and a sync subscription when you only wanted to fix a typo in a README. Downwrite is just an editor for Markdown files: a page you can edit directly, the raw Markdown one keystroke away, and your files left as plain text on your own disk.

## Features

- **Edit the rendered page.** Headings, lists, task lists, quotes, links, images, code and dividers are all editable in place. Type `/` at the start of a line for a block menu.
- **Tables you edit like tables.** Click a cell and type, Tab to the next one, add and remove rows and columns from hover menus, and drag borders to resize. It's still a plain GitHub-flavored Markdown table when you save.
- **Source mode on the same page.** ⌘1 and ⌘2 flip between Visual and the Markdown source without moving your place. Source dims the syntax so the words come first, and has find and replace.
- **Tabs on top or in a sidebar.** Classic tabs for a few files, a compact list for a dozen.
- **Focus mode and a hidden interface.** Focus mode keeps the line you're writing in the middle of the window and fades the text around it. Hide the interface to go full screen with nothing but the page. Set how many lines stay visible in Settings.
- **Feels at home on each platform.** Native menus, file dialogs and window styling on macOS, Windows 11 styling with Mica on Windows, and GNOME-style metrics on Linux. Light, dark or system theme.
- **No account, no cloud, no analytics.** Downwrite works on files on your computer and nothing else.

## Your files stay yours

Downwrite is careful with the files it opens:

- **It doesn't rewrite your Markdown.** Opening a file or switching between Visual and Source leaves its text as it was. Line endings and a UTF-8 byte-order mark are kept.
- **It tells you before an edit would lose something.** Front matter, raw HTML, footnotes and math can't round-trip through the visual editor, so files that contain them open read-only in Visual with a note saying what would change. Edit them in Source, or choose to edit visually anyway.
- **Saves are atomic.** Downwrite writes a temporary file and swaps it in, so a crash mid-save can't leave you with half a file.
- **It notices outside changes.** If another app changes or deletes the file, saving asks first and lets you compare, save a copy or replace it.
- **Unsaved work survives a restart.** Open documents and drafts are recovered after a quit or a crash.

## Download

| Platform | Status |
| --- | --- |
| **macOS** (Apple Silicon and Intel) | Signed and notarized. [Download the .dmg](https://github.com/adr1c-x/downwrite/releases/latest/download/Downwrite.dmg). The app checks for updates when it starts. |
| **Windows 11** (64-bit) | [Download the installer](https://github.com/adr1c-x/downwrite/releases/latest/download/Downwrite-Setup.exe). It installs for your user only, with no admin rights needed, and checks for updates when it starts. It isn't code-signed yet, so SmartScreen may warn the first time: choose **More info › Run anyway**. Signing through the SignPath Foundation is pending; see the [code signing policy](https://adr1c-x.github.io/downwrite/code-signing.html). |
| **Linux** | No packages yet. [Build from source](#build-from-source). |

## Keyboard shortcuts

Shortcuts use ⌘ on macOS and Ctrl on Windows and Linux, where ⌥ is Alt. Press ⌘/ in the app for the full list.

| Action | Shortcut |
| --- | --- |
| Visual / Source | ⌘1 / ⌘2 |
| Bold, italic, strikethrough | ⌘B, ⌘I, ⇧⌘X |
| Inline code, link | ⌘E, ⌘K |
| Paragraph, heading 1–3 | ⌥⌘0 – ⌥⌘3 |
| Bullet, numbered, task list | ⇧⌘8, ⇧⌘7, ⇧⌘9 |
| Quote, code block | ⇧⌘B, ⌥⌘C |
| Table, image | ⌥⌘T, ⇧⌘I |
| Find next / previous | ⌘G / ⇧⌘G |
| Focus mode | ⇧⌘F |
| Hide or show the interface | ⇧⌘H (or F11 on Windows and Linux), Esc to show it |
| Sidebar tabs | ⌘\ |
| Settings | ⌘, |
| Next document | ⌃Tab |

## Build from source

You need Node.js 22.12 or later, Rust 1.90 or later, and your platform's [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run desktop          # run the app in development mode
npm run desktop:build    # package an app for this platform
```

On Windows, `npm run desktop:build -- --bundles nsis` makes an installer; on Linux, `--bundles deb` makes a Debian package. See [CONTRIBUTING.md](CONTRIBUTING.md) for the browser preview, tests and how the project is put together.

## Built with

[Tauri 2](https://v2.tauri.app/) with a small Rust backend for file access, [React](https://react.dev/), [Tiptap](https://tiptap.dev/) and [ProseMirror](https://prosemirror.net/) for the visual editor, and [CodeMirror 6](https://codemirror.net/) for source mode. Table controls are adapted from [editorcn](https://github.com/shadcn-labs/editorcn), and the interface uses [shadcn/ui](https://ui.shadcn.com/) and [Base UI](https://base-ui.com/). Icons are SF Symbols on macOS, [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) on Windows and [Lucide](https://lucide.dev/) on Linux.

## License

Downwrite is released under the [MIT License](LICENSE). Third-party code and artwork keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
