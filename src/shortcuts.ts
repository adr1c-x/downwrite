import type { EditorCommand } from './EditorPane';
import type { Theme } from './types';

/* Every keyboard shortcut in one place. Accelerators use Tauri's syntax so the
   same strings label native menus, drive the key handler in App, and fill the
   shortcut reference. Where possible they follow Google Docs / Notion / Tiptap
   defaults and platform conventions. */

export type AppAction =
  | 'new' | 'open' | 'save' | 'save-as' | 'close' | 'quit' | 'undo' | 'redo'
  | 'find' | 'find-next' | 'find-previous' | 'shortcuts' | 'settings' | 'check-updates'
  | 'mode:visual' | 'mode:source' | 'toggle-sidebar' | 'toggle-line-numbers' | 'next-document' | 'previous-document'
  | 'toggle-focus' | 'toggle-interface'
  | `theme:${Theme}` | `format:${EditorCommand}`;

const mac = typeof navigator !== 'undefined' && navigator.platform.toLowerCase().includes('mac');

/** The first accelerator labels menus; any of them triggers the action. */
export const shortcuts: Partial<Record<AppAction, string[]>> = {
  new: ['CmdOrCtrl+N'], open: ['CmdOrCtrl+O'], save: ['CmdOrCtrl+S'], 'save-as': ['CmdOrCtrl+Shift+S'], close: ['CmdOrCtrl+W'],
  undo: ['CmdOrCtrl+Z'], redo: ['CmdOrCtrl+Shift+Z', ...(mac ? [] : ['CmdOrCtrl+Y'])],
  find: ['CmdOrCtrl+F'], 'find-next': ['CmdOrCtrl+G', ...(mac ? [] : ['F3'])], 'find-previous': ['CmdOrCtrl+Shift+G', ...(mac ? [] : ['Shift+F3'])],
  shortcuts: ['CmdOrCtrl+/'], settings: ['CmdOrCtrl+,'],
  'mode:visual': ['CmdOrCtrl+1'], 'mode:source': ['CmdOrCtrl+2'],
  'toggle-sidebar': ['CmdOrCtrl+\\'],
  // Not Shift+T: browsers keep it for reopening a tab, so the web build would never see it.
  'toggle-focus': ['CmdOrCtrl+Shift+F'], 'toggle-interface': ['CmdOrCtrl+Shift+H', ...(mac ? [] : ['F11'])],
  'next-document': mac ? ['CmdOrCtrl+Shift+]', 'Ctrl+Tab'] : ['Ctrl+Tab'],
  'previous-document': mac ? ['CmdOrCtrl+Shift+[', 'Ctrl+Shift+Tab'] : ['Ctrl+Shift+Tab'],
  'format:bold': ['CmdOrCtrl+B'], 'format:italic': ['CmdOrCtrl+I'], 'format:strike': ['CmdOrCtrl+Shift+X'],
  'format:code': ['CmdOrCtrl+E'], 'format:link': ['CmdOrCtrl+K'],
  'format:paragraph': ['CmdOrCtrl+Alt+0'], 'format:heading1': ['CmdOrCtrl+Alt+1'], 'format:heading2': ['CmdOrCtrl+Alt+2'], 'format:heading3': ['CmdOrCtrl+Alt+3'],
  'format:bulletList': ['CmdOrCtrl+Shift+8'], 'format:orderedList': ['CmdOrCtrl+Shift+7'], 'format:taskList': ['CmdOrCtrl+Shift+9'],
  'format:quote': ['CmdOrCtrl+Shift+B'], 'format:codeBlock': ['CmdOrCtrl+Alt+C'],
  'format:table': ['CmdOrCtrl+Alt+T'], 'format:image': ['CmdOrCtrl+Shift+I'],
};

export const shortcut = (action: AppAction) => shortcuts[action]?.[0];

// Matching key events

const codes: Record<string, string> = { '/': 'Slash', '\\': 'Backslash', '[': 'BracketLeft', ']': 'BracketRight', ',': 'Comma', Tab: 'Tab', F3: 'F3', F11: 'F11' };
/** Physical key codes keep matching when Shift or Option change the character typed. */
const keyCode = (key: string) => codes[key] ?? (/^\d$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`);

function matches(accelerator: string, event: KeyboardEvent) {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  const want = { meta: false, ctrl: false, alt: parts.includes('Alt'), shift: parts.includes('Shift') };
  if (parts.includes('CmdOrCtrl')) want[mac ? 'meta' : 'ctrl'] = true;
  if (parts.includes('Ctrl')) want.ctrl = true;
  return event.code === keyCode(key) && event.metaKey === want.meta && event.ctrlKey === want.ctrl && event.altKey === want.alt && event.shiftKey === want.shift;
}

export function actionForKey(event: KeyboardEvent): AppAction | undefined {
  return (Object.keys(shortcuts) as AppAction[]).find(action => shortcuts[action]!.some(accelerator => matches(accelerator, event)));
}

// Display

/** Formats an accelerator such as CmdOrCtrl+Shift+S for display. */
export function shortcutLabel(accelerator: string) {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  if (!mac) return [...parts.map(part => part === 'CmdOrCtrl' ? 'Ctrl' : part), key].join('+');
  const symbols: Record<string, string> = { CmdOrCtrl: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃' };
  return ['Ctrl', 'Alt', 'Shift', 'CmdOrCtrl'].filter(mod => parts.includes(mod)).map(mod => symbols[mod]).join('') + (key === 'Tab' ? '⇥' : key);
}

/** Formats an accelerator for aria-keyshortcuts, e.g. Meta+Shift+S. */
export const ariaShortcut = (accelerator: string) => accelerator.replace('CmdOrCtrl', mac ? 'Meta' : 'Control').replace(/\bCtrl\b/, 'Control');

/** The shortcut reference, grouped as in the menus. */
export const reference: { title: string; items: [string, AppAction | string][] }[] = [
  { title: 'Documents', items: [['New document', 'new'], ['Open file', 'open'], ['Save', 'save'], ['Save as', 'save-as'], ['Close document', 'close'], ['Next document', 'next-document'], ['Previous document', 'previous-document']] },
  { title: 'Editing', items: [['Undo', 'undo'], ['Redo', 'redo'], ['Find', 'find'], ['Find next / previous', 'find-next'], ['Visual editor', 'mode:visual'], ['Markdown source', 'mode:source']] },
  { title: 'Text', items: [['Bold', 'format:bold'], ['Italic', 'format:italic'], ['Strikethrough', 'format:strike'], ['Inline code', 'format:code'], ['Link', 'format:link']] },
  { title: 'Blocks', items: [['Paragraph', 'format:paragraph'], ['Heading 1 / 2 / 3', 'format:heading1'], ['Bullet list', 'format:bulletList'], ['Numbered list', 'format:orderedList'], ['Task list', 'format:taskList'], ['Quote', 'format:quote'], ['Code block', 'format:codeBlock'], ['Table', 'format:table'], ['Image', 'format:image'], ['Block menu', '/ at the start of a line']] },
  { title: 'Tables', items: [['Next / previous cell', 'Tab / ⇧Tab'], ['Next cell, or new row at the end', 'Enter'], ['Line break in a cell', '⇧Enter']] },
  { title: 'View', items: [['Focus mode', 'toggle-focus'], ['Hide or show the interface', 'toggle-interface'], ['Show the interface', 'Esc'], ['Toggle sidebar tabs', 'toggle-sidebar'], ['Settings', 'settings'], ['Keyboard shortcuts', 'shortcuts']] },
];

/** Keys to show for a reference row: an action's shortcut, or literal text. */
export function referenceKeys(entry: AppAction | string) {
  if (entry === 'format:heading1') return ['format:heading1', 'format:heading2', 'format:heading3'].map(a => shortcutLabel(shortcut(a as AppAction)!)).join(' / ');
  if (entry === 'find-next') return `${shortcutLabel(shortcut('find-next')!)} / ${shortcutLabel(shortcut('find-previous')!)}`;
  const accelerator = shortcut(entry as AppAction);
  return accelerator ? shortcutLabel(accelerator) : entry;
}
