import { describe, expect, it } from 'vitest';
import { recentMenu } from './menus';
import type { MenuEntry } from './menus';

const labels = { menu: 'Open recent', clear: 'Clear recent files' };
const names = (entry: MenuEntry) => entry.type === 'submenu' ? entry.items.map(item => item.type === 'item' ? item.label : '—') : [];

describe('recent files menu', () => {
  it('lists files by name, adding the folder only when names repeat', () => {
    const menu = recentMenu([
      { path: 'C:\\Work\\notes.md', name: 'notes.md' },
      { path: '/home/me/Personal/notes.md', name: 'notes.md' },
      { path: 'C:\\Work\\plan.md', name: 'plan.md' },
    ], () => {}, () => {}, labels);
    expect(names(menu)).toEqual(['notes.md — Work', 'notes.md — Personal', 'plan.md', '—', 'Clear recent files']);
  });

  it('shows a disabled placeholder when there are no recent files', () => {
    const menu = recentMenu([], () => {}, () => {}, labels);
    expect(menu.type === 'submenu' && menu.items).toEqual([expect.objectContaining({ label: 'No recent files', disabled: true })]);
  });
});
