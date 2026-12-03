import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Check } from '@downwrite-icons';
import { desktop } from './files';
import type { RecentFile } from './files';
import { ariaShortcut, shortcutLabel } from './shortcuts';
import { Button } from './components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from './components/ui/dropdown-menu';

/* One description of each menu, shown as a native menu in the desktop app and
   as a Base UI dropdown in the browser. */

/** Toolbar controls that move into menus as the window narrows (see styles.css). */
export type Overflow = 'file' | 'history' | 'redo' | 'block' | 'link';
const overflowSource: Record<Overflow, string> = { file: '.file-secondary', history: '.history-actions', redo: '.redo-action', block: '.block-primary', link: '.link-primary' };

export type MenuEntry =
  | { type: 'item'; label: string; run: () => void; ariaLabel?: string; shortcut?: string; disabled?: boolean; checked?: boolean; destructive?: boolean; icon?: ComponentType; glyph?: string; detail?: string; overflow?: Overflow }
  | { type: 'group'; label?: string; items: MenuEntry[]; overflow?: Overflow; /** Shown as a submenu in native menus. */ submenu?: boolean }
  | { type: 'submenu'; label: string; items: MenuEntry[]; /** macOS: the Window or Help menu AppKit manages. */ role?: 'window' | 'help' }
  | { type: 'separator' }
  /** A system-provided item (Copy, Hide, Enter Full Screen…), shown only in native menus. */
  | { type: 'native'; item: 'About' | 'Services' | 'Hide' | 'HideOthers' | 'ShowAll' | 'Cut' | 'Copy' | 'Paste' | 'SelectAll' | 'Fullscreen' | 'Minimize' | 'Maximize' | 'BringAllToFront' };

export const item = (label: string, run: () => void, options: Omit<Extract<MenuEntry, { type: 'item' }>, 'type' | 'label' | 'run'> = {}): MenuEntry => ({ type: 'item', label, run, ...options });
export const separator: MenuEntry = { type: 'separator' };

/** The recent files submenu. Files are listed by name, with their folder added
    when two share a name; the last item clears the list. */
export function recentMenu(files: RecentFile[], open: (path: string) => void, clear: () => void, labels: { menu: string; clear: string }): MenuEntry {
  const folder = (path: string) => path.split(/[\\/]/).slice(-2, -1)[0] ?? '';
  const label = (file: RecentFile) => files.filter(other => other.name === file.name).length > 1 ? `${file.name} — ${folder(file.path)}` : file.name;
  return { type: 'submenu', label: labels.menu, items: files.length
    ? [...files.map(file => item(label(file), () => open(file.path), { ariaLabel: file.path })), separator, item(labels.clear, clear)]
    : [item('No recent files', () => {}, { disabled: true })] };
}

export const nativeMenus = desktop;
/** Toolbar menus open as native menus on macOS and Linux. Windows uses the
    in-app menus styled like WinUI's MenuFlyout instead: Win32 popup menus keep
    the compact pre-Windows 11 layout, and Tauri can't show WinUI menus.
    Read when used: main.tsx sets data-platform after this module is imported. */
export const nativePopups = () => nativeMenus && document.documentElement.dataset.platform !== 'windows';
/** The macOS menu bar holds every option, so the toolbar's options menu is left out there. */
export const optionsInMenuBar = () => nativeMenus && document.documentElement.dataset.platform === 'mac';

// Browser dropdowns

function DomEntries({ entries }: { entries: MenuEntry[] }): ReactNode {
  return entries.map((entry, index) => {
    if (entry.type === 'native') return null;
    if (entry.type === 'separator') return <DropdownMenuSeparator key={index} />;
    if (entry.type === 'group') return <DropdownMenuGroup key={index} className={entry.overflow && `${entry.overflow}-overflow`}>
      {entry.label && <DropdownMenuLabel>{entry.label}</DropdownMenuLabel>}<DomEntries entries={entry.items} />
    </DropdownMenuGroup>;
    if (entry.type === 'submenu') return <DropdownMenuSub key={index}>
      <DropdownMenuSubTrigger><span className="menu-icon" />{entry.label}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="downwrite-menu"><DomEntries entries={entry.items} /></DropdownMenuSubContent>
    </DropdownMenuSub>;
    const Icon = entry.icon;
    return <DropdownMenuItem key={index} className={entry.overflow && `${entry.overflow}-overflow`} aria-label={entry.ariaLabel ?? entry.label} aria-keyshortcuts={entry.shortcut && ariaShortcut(entry.shortcut)} disabled={entry.disabled} variant={entry.destructive ? 'destructive' : 'default'} onClick={entry.run}>
      {entry.glyph ? <span className="block-glyph">{entry.glyph}</span> : Icon ? <Icon /> : <span className="menu-icon" />}
      {entry.label}
      {entry.detail && <small className="ml-auto">{entry.detail}</small>}
      {entry.shortcut && <kbd>{shortcutLabel(entry.shortcut)}</kbd>}
      {/* Checkable items keep the slot when unchecked, so platforms can give checks their own column. */}
      {entry.checked !== undefined && <span className="menu-check" data-checked={entry.checked || undefined}>{entry.checked && <Check />}</span>}
    </DropdownMenuItem>;
  });
}

// Native menus (built by src-tauri/src/menu.rs)

type NativeSpec =
  | { type: 'item'; id: string; label: string; accelerator?: string; enabled: boolean; checked?: boolean }
  | { type: 'separator' }
  | { type: 'submenu'; label: string; items: NativeSpec[]; role?: 'window' | 'help' }
  | { type: 'native'; item: string };

/** Item ids for the menu bar and for the open popup; a popup's ids are replaced by the next one. */
export const menuActions = { bar: new Map<string, () => void>(), popup: new Map<string, () => void>() };
let nextId = 0;
if (nativeMenus) void listen<string>('menu-action', event => (menuActions.popup.get(event.payload) ?? menuActions.bar.get(event.payload))?.());

const inToolbar = (overflow?: Overflow) => {
  if (!overflow) return false;
  const source = document.querySelector(overflowSource[overflow]);
  return !!source && getComputedStyle(source).display !== 'none';
};

/** Describes entries for the native menu builder, dropping overflow entries whose
    toolbar control is visible and collapsing separators around group boundaries. */
export function nativeSpec(entries: MenuEntry[], actions: Map<string, () => void>): NativeSpec[] {
  const sections: NativeSpec[][] = [[]];
  const section = () => sections[sections.length - 1];
  for (const entry of entries) {
    if (entry.type === 'separator') sections.push([]);
    else if (entry.type === 'native') section().push({ type: 'native', item: entry.item });
    else if (entry.type === 'item') {
      if (inToolbar(entry.overflow)) continue;
      const id = `menu-${++nextId}`;
      actions.set(id, entry.run);
      section().push({ type: 'item', id, label: entry.label, accelerator: entry.shortcut, enabled: !entry.disabled, checked: entry.checked });
    } else if (entry.type === 'submenu' || (entry.type === 'group' && entry.submenu)) {
      if (entry.type === 'group' && inToolbar(entry.overflow)) continue;
      section().push({ type: 'submenu', label: entry.label ?? '', items: nativeSpec(entry.items, actions), role: entry.type === 'submenu' ? entry.role : undefined });
    } else {
      if (inToolbar(entry.overflow)) continue;
      sections.push(nativeSpec(entry.items, actions), []);
    }
  }
  return sections.filter(part => part.length).flatMap((part, index) => index ? [{ type: 'separator' } as const, ...part] : part);
}

/** The trigger whose native menu is open. Clicking that button closes the menu,
    and Windows then delivers the same click to the button, often before the
    popup command has returned. While a native menu is open no other click can
    reach the page, so a click on its trigger is that closing click: ignore it
    rather than reopen the menu. */
let openTrigger: HTMLElement | null = null;

async function popup(entries: MenuEntry[], anchor: HTMLElement, align: 'start' | 'end') {
  if (openTrigger === anchor) return;
  openTrigger = anchor;
  menuActions.popup.clear();
  const items = nativeSpec(entries, menuActions.popup);
  const rect = anchor.getBoundingClientRect();
  // Native menus open from their leading edge; an end-aligned menu starts near the trigger's trailing edge instead.
  // Windows can align the menu's trailing edge exactly, so it also gets `right`.
  const x = align === 'end' ? Math.max(rect.left, rect.right - 220) : rect.left;
  try { await invoke('popup_menu', { items, x, y: rect.bottom + 4, right: align === 'end' ? rect.right : null }); }
  // The closing click, if any, arrives within a frame or two of the command returning.
  finally { setTimeout(() => { if (openTrigger === anchor) openTrigger = null; }, 100); }
}

// Toolbar menu button

export function ToolbarMenu({ label, trigger, entries, className, disabled, editorMenu = false, align = 'start', icon = false }: {
  label: string; trigger: ReactNode; entries: MenuEntry[]; className?: string; disabled?: boolean;
  editorMenu?: boolean; align?: 'start' | 'end'; icon?: boolean;
}) {
  const size = icon ? 'icon' : 'default';
  const [open, setOpen] = useState(false);
  if (nativePopups()) return <Button variant="ghost" size={size} className={className} aria-label={label} aria-haspopup="menu" title={icon ? label : undefined} disabled={disabled}
    onMouseDown={event => event.preventDefault()} onClick={event => { void popup(entries, event.currentTarget, align); }}>{trigger}</Button>;
  // The trigger's tooltip would cover the open menu, so it is dropped while the menu is open.
  return <DropdownMenu open={open} onOpenChange={setOpen}>
    <DropdownMenuTrigger render={<Button variant="ghost" size={size} className={className} aria-label={label} title={icon && !open ? label : undefined} disabled={disabled} onMouseDown={event => event.preventDefault()} />}>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent aria-label={label} align={align} className={`downwrite-menu${align === 'end' ? ' document-menu' : ''}`} finalFocus={editorMenu ? false : closeType => closeType === 'keyboard'}><DomEntries entries={entries} /></DropdownMenuContent>
  </DropdownMenu>;
}
