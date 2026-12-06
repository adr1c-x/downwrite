import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { item, menuActions, nativeMenus, nativeSpec, recentMenu, separator } from './menus';
import type { RecentFile } from './files';
import type { MenuEntry } from './menus';
import type { BlockCommand, EditorCommand } from './EditorPane';
import { shortcut } from './shortcuts';
import { updatesSupported } from './files';
import type { AppAction } from './shortcuts';

export type { AppAction };
import type { EditMode, TabLayout, Theme } from './types';

export interface AppMenuState {
  canUndo: boolean; canRedo: boolean; saving: boolean;
  /** The visual editor is showing and can edit the document. */
  canFormat: boolean;
  mode: EditMode; tabLayout: TabLayout; theme: Theme; lineNumbers: boolean;
  focus: boolean; interfaceHidden: boolean;
  recent: RecentFile[];
}

export interface RecentActions { open: (path: string) => void; clear: () => void }

// Read when used: main.tsx sets data-platform after this module is imported.
const platform = () => document.documentElement.dataset.platform;
const blockItems: [BlockCommand, string][] = [
  ['paragraph', 'Paragraph'], ['heading1', 'Heading 1'], ['heading2', 'Heading 2'], ['heading3', 'Heading 3'],
  ['bulletList', 'Bullet List'], ['orderedList', 'Numbered List'], ['taskList', 'Task List'], ['quote', 'Quote'], ['codeBlock', 'Code Block'],
];

/** The macOS menu bar. */
function model(state: AppMenuState, run: (action: AppAction) => void, recent: RecentActions): MenuEntry[] {
  const action = (label: string, name: AppAction, options: { disabled?: boolean; checked?: boolean } = {}) => item(label, () => run(name), { shortcut: shortcut(name), ...options });
  const format = (label: string, command: EditorCommand) => action(label, `format:${command}`, { disabled: !state.canFormat });
  const documents = [action('Show Next Document', 'next-document'), action('Show Previous Document', 'previous-document')];
  return [
    { type: 'submenu', label: 'Downwrite', items: [
      { type: 'native', item: 'About' },
      ...updatesSupported() ? [action('Check for Updates…', 'check-updates')] : [], separator,
      action('Settings…', 'settings'), separator,
      { type: 'native', item: 'Services' }, separator,
      { type: 'native', item: 'Hide' }, { type: 'native', item: 'HideOthers' }, { type: 'native', item: 'ShowAll' }, separator,
      item('Quit Downwrite', () => run('quit'), { shortcut: 'CmdOrCtrl+Q' }),
    ] },
    { type: 'submenu', label: 'File', items: [
      action('New Document', 'new'),
      action('Open…', 'open'),
      recentMenu(state.recent, recent.open, recent.clear, { menu: 'Open Recent', clear: 'Clear Menu' }),
      separator,
      action('Close Document', 'close'),
      action('Save', 'save', { disabled: state.saving }),
      action('Save As…', 'save-as'),
    ] },
    { type: 'submenu', label: 'Edit', items: [
      action('Undo', 'undo', { disabled: !state.canUndo }),
      action('Redo', 'redo', { disabled: !state.canRedo }),
      separator,
      { type: 'native', item: 'Cut' }, { type: 'native', item: 'Copy' }, { type: 'native', item: 'Paste' }, { type: 'native', item: 'SelectAll' },
      separator,
      { type: 'submenu', label: 'Find', items: [action('Find…', 'find'), action('Find Next', 'find-next'), action('Find Previous', 'find-previous')] },
    ] },
    { type: 'submenu', label: 'Format', items: [
      format('Bold', 'bold'),
      format('Italic', 'italic'),
      format('Strikethrough', 'strike'),
      format('Inline Code', 'code'),
      separator,
      format('Link…', 'link'),
      separator,
      { type: 'submenu', label: 'Block Type', items: blockItems.map(([command, label]) => format(label, command)) },
      { type: 'submenu', label: 'Insert', items: [format('Table', 'table'), format('Image from URL…', 'image'), format('Code Block', 'codeBlock'), format('Divider', 'divider')] },
    ] },
    { type: 'submenu', label: 'View', items: [
      action('Visual Editor', 'mode:visual', { checked: state.mode === 'visual' }),
      action('Markdown Source', 'mode:source', { checked: state.mode === 'source' }),
      action('Show Line Numbers in Source', 'toggle-line-numbers', { checked: state.lineNumbers }),
      separator,
      action('Show Tabs in Sidebar', 'toggle-sidebar', { checked: state.tabLayout === 'vertical' }),
      { type: 'submenu', label: 'Appearance', items: [
        action('Light', 'theme:light', { checked: state.theme === 'light' }),
        action('Dark', 'theme:dark', { checked: state.theme === 'dark' }),
        action('System', 'theme:system', { checked: state.theme === 'system' }),
      ] },
      separator,
      action('Focus Mode', 'toggle-focus', { checked: state.focus }),
      action(state.interfaceHidden ? 'Show Interface' : 'Hide Interface', 'toggle-interface'),
      { type: 'native', item: 'Fullscreen' },
    ] },
    { type: 'submenu', label: 'Window', role: 'window', items: [
      { type: 'native', item: 'Minimize' }, { type: 'native', item: 'Maximize' }, separator, ...documents, separator, { type: 'native', item: 'BringAllToFront' },
    ] },
    { type: 'submenu', label: 'Help', role: 'help', items: [action('Keyboard Shortcuts', 'shortcuts')] },
  ];
}

/** Keeps the macOS menu bar in step with the app. Windows and Linux have no menu bar,
    following modern Windows 11 and GNOME apps; they use the toolbar's options menu
    and keyboard shortcuts instead. */
export function useAppMenu(state: AppMenuState, run: (action: AppAction) => void, recent: RecentActions) {
  const runRef = useRef(run); runRef.current = run;
  const recentRef = useRef(recent); recentRef.current = recent;
  // Check items toggle themselves when chosen; rebuilding restores the app's state.
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify(state);
  useEffect(() => {
    if (!nativeMenus || platform() !== 'mac') return;
    const actions = new Map<string, () => void>();
    const entries = model(state, action => { runRef.current(action); setRevision(r => r + 1); }, {
      open: path => recentRef.current.open(path), clear: () => recentRef.current.clear(),
    });
    const items = nativeSpec(entries, actions);
    menuActions.bar = actions;
    invoke('set_app_menu', { items }).catch(error => console.error('Menu bar', error));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures `state`.
  }, [key, revision]);
}
