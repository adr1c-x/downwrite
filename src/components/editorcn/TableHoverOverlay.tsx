// Adapted from editorcn's TableHoverOverlay (MIT, Abdullah Mukadam).
// See THIRD_PARTY_NOTICES.md. Downwrite keeps GFM cells and uses Luma menus.
import type { ChainedCommands, Editor } from '@tiptap/core';
import { MoreHorizontal, MoreVertical, Plus, Trash2, ArrowRight, ArrowLeft, ArrowUp, ArrowDown } from '@downwrite-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';

type Target = { table: HTMLTableElement; row: number; col: number };
type Layout = {
  left: number; top: number; width: number; bottom: number; height: number;
  colCenter: number; rowCenter: number; columnVisible: boolean; rowVisible: boolean;
  addColumn: boolean; addRow: boolean;
};

export function TableHoverOverlay({ editor }: { editor: Editor }) {
  const target = useRef<Target | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useRef(0);
  const observer = useRef<ResizeObserver | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [menu, setMenu] = useState<'column' | 'row' | null>(null);
  const menuRef = useRef(menu); menuRef.current = menu;

  const cancelHide = useCallback(() => { clearTimeout(hideTimer.current); }, []);
  const hide = useCallback(() => {
    cancelHide(); target.current = null; observer.current?.disconnect(); setLayout(null); setMenu(null);
  }, [cancelHide]);
  const scheduleHide = useCallback(() => {
    cancelHide();
    if (!menuRef.current) hideTimer.current = setTimeout(hide, 240);
  }, [cancelHide, hide]);

  const recompute = useCallback(() => {
    const active = target.current;
    if (!active?.table.isConnected || editor.isDestroyed) { hide(); return; }
    const { table, row, col } = active;
    const wrapper = table.closest<HTMLElement>('.tableWrapper');
    const viewport = table.closest<HTMLElement>('.document-scroll');
    const cell = table.rows[0]?.cells[col];
    const rowElement = table.rows[row];
    if (!wrapper || !viewport || !cell || !rowElement) { hide(); return; }
    const t = table.getBoundingClientRect();
    const w = wrapper.getBoundingClientRect();
    const v = viewport.getBoundingClientRect();
    const c = cell.getBoundingClientRect();
    const r = rowElement.getBoundingClientRect();
    const left = Math.max(w.left, v.left), right = Math.min(w.right, v.right);
    const colCenter = c.left + c.width / 2, rowCenter = r.top + r.height / 2;
    // Only measure the hovered row and column. Recompute after layout events,
    // rather than scanning the entire table on every animation frame.
    setLayout({ left, top: t.top, bottom: t.bottom, width: right - left, height: Math.min(t.bottom, v.bottom) - Math.max(t.top, v.top), colCenter, rowCenter,
      columnVisible: colCenter > left && colCenter < right && t.top >= v.top + 28 && t.top < v.bottom,
      rowVisible: rowCenter > v.top + 14 && rowCenter < v.bottom - 14,
      addColumn: col === table.rows[0].cells.length - 1 && t.right <= right + 2 && t.top >= v.top && t.bottom <= v.bottom - 32,
      addRow: row === table.rows.length - 1 && t.bottom >= v.top && t.bottom <= v.bottom - 34,
    });
  }, [editor, hide]);
  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(recompute);
  }, [recompute]);

  useEffect(() => {
    const dom = editor.view.dom;
    const showCell = (cell: HTMLTableCellElement) => {
      if (menuRef.current || !editor.isEditable) return;
      const table = cell.closest('table');
      if (!table || !dom.contains(table)) return;
      const rowElement = cell.parentElement as HTMLTableRowElement;
      const next = { table, row: rowElement.rowIndex, col: cell.cellIndex };
      cancelHide();
      if (target.current?.table !== table) {
        observer.current?.disconnect();
        observer.current = new ResizeObserver(schedule);
        observer.current.observe(table); observer.current.observe(dom);
      }
      target.current = next; schedule();
    };
    const over = (event: PointerEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      if (element?.closest('[data-table-ui]')) { cancelHide(); return; }
      const cell = element?.closest<HTMLTableCellElement>('td, th');
      if (cell && dom.contains(cell)) showCell(cell);
      else if (element?.closest('.tableWrapper') === target.current?.table.closest('.tableWrapper')) cancelHide();
      else scheduleHide();
    };
    const select = () => {
      if (!editor.isFocused || menuRef.current) return;
      const node = editor.view.domAtPos(editor.state.selection.from).node;
      const element = node instanceof Element ? node : node.parentElement;
      const cell = element?.closest<HTMLTableCellElement>('td, th');
      if (cell) showCell(cell); else hide();
    };
    const leave = () => scheduleHide();
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerleave', leave);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    editor.on('transaction', schedule);
    editor.on('selectionUpdate', select);
    return () => {
      cancelHide(); cancelAnimationFrame(frame.current); observer.current?.disconnect();
      document.removeEventListener('pointerover', over); document.removeEventListener('pointerleave', leave);
      window.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', schedule);
      editor.off('transaction', schedule); editor.off('selectionUpdate', select);
    };
  }, [editor, schedule, cancelHide, scheduleHide, hide]);

  const run = (axis: 'column' | 'row', op: (chain: ChainedCommands) => ChainedCommands) => {
    const active = target.current;
    if (!active || !active.table.isConnected || !editor.isEditable) return;
    // Select the hovered cell, even when the caret is in a different table.
    const cell = active.table.rows[axis === 'row' ? active.row : 0]?.cells[axis === 'column' ? active.col : 0];
    if (!cell) return;
    const pos = editor.view.posAtDOM(cell, 0);
    op(editor.chain().focus().setTextSelection(pos)).run();
    hide();
  };
  const changeMenu = (axis: 'column' | 'row', open: boolean) => {
    cancelHide(); menuRef.current = open ? axis : null; setMenu(menuRef.current);
    if (!open) scheduleHide();
  };

  if (!layout || !editor.isEditable) return null;
  return createPortal(<div className="ext-table-overlay" data-table-ui>
    {layout.columnVisible && <div className="ext-table-control" style={{ left: layout.colCenter - 18, top: layout.top - 32 }}>
      <DropdownMenu open={menu === 'column'} onOpenChange={open => changeMenu('column', open)}>
        <DropdownMenuTrigger render={<Button variant="secondary" size="icon-sm" className="ext-table-grip" aria-label="Column actions" title="Column actions" onMouseDown={event => event.preventDefault()} />}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent data-table-ui className="downwrite-menu" aria-label="Column actions" finalFocus={false}>
          <DropdownMenuItem onClick={() => run('column', c => c.addColumnBefore())}><ArrowLeft />Insert column left</DropdownMenuItem>
          <DropdownMenuItem onClick={() => run('column', c => c.addColumnAfter())}><ArrowRight />Insert column right</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => run('column', c => c.deleteColumn())}><Trash2 />Delete column</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
    {layout.rowVisible && <div className="ext-table-control" style={{ left: layout.left - 36, top: layout.rowCenter - 16 }}>
      <DropdownMenu open={menu === 'row'} onOpenChange={open => changeMenu('row', open)}>
        <DropdownMenuTrigger render={<Button variant="secondary" size="icon-sm" className="ext-table-grip" aria-label="Row actions" title="Row actions" onMouseDown={event => event.preventDefault()} />}><MoreVertical /></DropdownMenuTrigger>
        <DropdownMenuContent data-table-ui side="right" className="downwrite-menu" aria-label="Row actions" finalFocus={false}>
          <DropdownMenuItem onClick={() => run('row', c => c.addRowBefore())}><ArrowUp />Insert row above</DropdownMenuItem>
          <DropdownMenuItem onClick={() => run('row', c => c.addRowAfter())}><ArrowDown />Insert row below</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => run('row', c => c.deleteRow())}><Trash2 />Delete row</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
    {layout.addColumn && <Button variant="ghost" className="ext-table-add ext-table-add-column" aria-label="Add column at end" style={{ left: layout.left + layout.width + 4, top: layout.top, height: layout.height }} onMouseDown={event => event.preventDefault()} onClick={() => run('column', c => c.addColumnAfter())}><Plus /></Button>}
    {layout.addRow && <Button variant="ghost" className="ext-table-add ext-table-add-row" aria-label="Add row at end" style={{ left: layout.left, top: layout.bottom + 6, width: layout.width }} onMouseDown={event => event.preventDefault()} onClick={() => run('row', c => c.addRowAfter())}><Plus /></Button>}
  </div>, document.body);
}
