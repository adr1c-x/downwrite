import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import { Bold, Italic, Strikethrough, Code2, Link2, Table2, ImageIcon, Minus, ChevronDown, Plus, Trash2, Columns3, Rows3, X, ArrowUp, ArrowDown, AlignLeft, AlignCenter, AlignRight } from '@downwrite-icons';
import { editorExtensions, visualEditIssues, summarizeVisualIssues, isMarkdownContentChange } from './extensions';
import SourceEditor from './SourceEditor';
import type { SourceHandle } from './SourceEditor';
import type { DocumentState, TabLayout } from './types';
import { ToolButton as Tool } from './ToolbarControls';
import { ToolbarMenu, item, separator } from './menus';
import { shortcut } from './shortcuts';
import type { MenuEntry } from './menus';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './components/ui/dialog';
import { TableHoverOverlay } from './components/editorcn/TableHoverOverlay';
import { centerCaret, fadeStyle, followCaret, SOURCE_LINE, VISUAL_FADE_LINE } from './focus';
import type { Settings } from './settings';

export type BlockCommand = 'paragraph' | 'heading1' | 'heading2' | 'heading3' | 'bulletList' | 'orderedList' | 'taskList' | 'quote' | 'codeBlock' | 'table' | 'divider';
export type EditorCommand = BlockCommand | 'bold' | 'italic' | 'strike' | 'code' | 'link' | 'image';
export interface EditorHandle { find: () => void; findNext: (direction: 1 | -1) => void; focus: () => void; command: (name: EditorCommand) => void }
interface Props {
  doc: DocumentState; dark: boolean; onChange: (content: string) => void; undo: () => void; redo: () => void; onMode: () => void; onVisualAnyway: () => void;
  toolbarStart: ReactNode; toolbarEnd: (formatting: MenuEntry[]) => ReactNode; tabStrip: ReactNode; tabLayout: TabLayout; lineNumbers: boolean; recoveryNotice: ReactNode; diskNotice: ReactNode; statusBar: ReactNode;
  /** Focus Mode: typewriter scrolling and the fade around the current line. */
  focus: boolean; settings: Settings;
}
type Slash = { from: number; to: number; query: string; x: number; y: number };

const blocks: { id: BlockCommand; name: string; hint: string; icon: string; action: (e: Editor) => void }[] = [
  { id: 'paragraph', name: 'Paragraph', hint: 'Plain text', icon: 'T', action: (e: Editor) => e.chain().focus().setParagraph().run() },
  { id: 'heading1', name: 'Heading 1', hint: 'Level 1 heading', icon: 'H₁', action: (e: Editor) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { id: 'heading2', name: 'Heading 2', hint: 'Level 2 heading', icon: 'H₂', action: (e: Editor) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { id: 'heading3', name: 'Heading 3', hint: 'Level 3 heading', icon: 'H₃', action: (e: Editor) => e.chain().focus().toggleHeading({ level: 3 }).run() },
  { id: 'bulletList', name: 'Bullet list', hint: 'Bulleted items', icon: '•', action: (e: Editor) => e.chain().focus().toggleBulletList().run() },
  { id: 'orderedList', name: 'Numbered list', hint: 'Numbered items', icon: '1.', action: (e: Editor) => e.chain().focus().toggleOrderedList().run() },
  { id: 'taskList', name: 'Task list', hint: 'Checkbox items', icon: '☑', action: (e: Editor) => e.chain().focus().toggleTaskList().run() },
  { id: 'quote', name: 'Quote', hint: 'Block quote', icon: '“', action: (e: Editor) => e.chain().focus().toggleBlockquote().run() },
  { id: 'codeBlock', name: 'Code block', hint: 'Fenced code', icon: '<>', action: (e: Editor) => e.chain().focus().toggleCodeBlock().run() },
  { id: 'table', name: 'Table', hint: 'Rows and columns', icon: '⊞', action: (e: Editor) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: 'divider', name: 'Divider', hint: 'Horizontal rule', icon: '—', action: (e: Editor) => e.chain().focus().setHorizontalRule().run() },
];

export default forwardRef<EditorHandle, Props>(function EditorPane(props, ref) {
  const callbacks = useRef(props); callbacks.current = props;
  const source = useRef<SourceHandle>(null);
  const [tick, setTick] = useState(0);
  const [slash, setSlash] = useState<Slash | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [urlDialog, setUrlDialog] = useState<'link' | 'image' | null>(null);
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [find, setFind] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const slashRef = useRef({ slash, slashIndex }); slashRef.current = { slash, slashIndex };
  const dismissed = useRef<number | null>(null);
  const serialized = useRef<string | null>(null);
  const issues = props.doc.visualAnyway ? [] : visualEditIssues(props.doc.content);
  const editing = props.doc.mode === 'visual' && !issues.length;

  const updateSlash = (editor: Editor) => {
    const { $from, from, empty } = editor.state.selection;
    const text = $from.parent.textBetween(0, $from.parentOffset, '\n');
    if (empty && $from.parent.type.name === 'paragraph' && /^\/[a-z0-9 ]*$/i.test(text) && dismissed.current !== from) {
      const coords = editor.view.coordsAtPos(from);
      setSlash({ from: from - text.length, to: from, query: text.slice(1), x: coords.left, y: coords.bottom + 8 });
    } else setSlash(null);
  };

  const editor = useEditor({
    extensions: editorExtensions(() => callbacks.current.undo(), () => callbacks.current.redo()),
    content: props.doc.content, contentType: 'markdown',
    editorProps: {
      attributes: { class: 'downwrite-document', role: 'textbox', 'aria-label': 'Visual document', 'aria-multiline': 'true', spellcheck: 'true' },
      handleKeyDown: (view, event) => {
        const current = slashRef.current;
        if (current.slash) {
          const filtered = blocks.filter(b => b.name.toLowerCase().includes(current.slash!.query.toLowerCase()));
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setSlashIndex(index => (index + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % Math.max(filtered.length, 1)); return true; }
          // Stopped here so it doesn't also bring back a hidden interface (App).
          if (event.key === 'Escape') { event.stopPropagation(); dismissed.current = view.state.selection.from; setSlash(null); return true; }
          if (event.key === 'Enter' && filtered.length) {
            event.preventDefault(); const e = editorRef.current;
            if (e) { e.chain().focus().deleteRange({ from: current.slash.from, to: current.slash.to }).run(); filtered[current.slashIndex % filtered.length].action(e); }
            setSlash(null); return true;
          }
        }
        if (event.key === 'Enter' && !event.shiftKey && editorRef.current?.isActive('table')) { event.preventDefault(); editorRef.current.commands.goToNextCell(); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: e, transaction }) => {
      const markdown = e.getMarkdown();
      // Width-only transactions must not normalize a file or create undo steps.
      if (isMarkdownContentChange(transaction) && markdown !== serialized.current) callbacks.current.onChange(markdown);
      serialized.current = markdown;
      setTick(t => t + 1); updateSlash(e);
    },
    onSelectionUpdate: ({ editor: e }) => { setTick(t => t + 1); updateSlash(e); },
  });
  const editorRef = useRef(editor); editorRef.current = editor;
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const typewriter = props.settings.typewriter;

  useEffect(() => {
    // Focus Mode in the visual editor. Source mode does the same inside CodeMirror.
    const region = area.current, scroll = scroller.current;
    if (!editor || !props.focus || props.doc.mode !== 'visual' || !region || !scroll) return;
    let frame = 0, pointer = false, glide = false;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { selection } = editor.state;
        // A selection shows in full, so nothing selected is hidden by the fade.
        region.toggleAttribute('data-focus-lifted', !selection.empty);
        // Wait for the button to come up, so a drag selection doesn't move under the pointer.
        if (pointer) return;
        let caret: { top: number; bottom: number };
        try { caret = editor.view.coordsAtPos(selection.head); } catch { return; }
        if (typewriter) centerCaret(scroll, caret, glide); else followCaret(region, scroll, caret);
        glide = false;
      });
    };
    const down = (event: PointerEvent) => { if (event.button === 0) pointer = true; };
    const up = () => { if (pointer) { pointer = false; glide = true; sync(); } };
    const scrolled = () => { if (!typewriter) sync(); };
    editor.on('selectionUpdate', sync); editor.on('update', sync);
    scroll.addEventListener('pointerdown', down); window.addEventListener('pointerup', up);
    scroll.addEventListener('scroll', scrolled, { passive: true });
    // Window resizes, including the full-screen animation, move the middle.
    const resize = new ResizeObserver(sync); resize.observe(scroll);
    sync();
    return () => {
      cancelAnimationFrame(frame); resize.disconnect();
      editor.off('selectionUpdate', sync); editor.off('update', sync);
      scroll.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); scroll.removeEventListener('scroll', scrolled);
      region.removeAttribute('data-focus-lifted'); region.style.removeProperty('--focus-y');
    };
  }, [editor, props.focus, props.doc.mode, typewriter]);

  useEffect(() => {
    // Also refresh the read-only view, so it shows edits made in Source.
    if (editor && props.doc.mode === 'visual' && editor.getMarkdown() !== props.doc.content) {
      const position = editor.state.selection.from;
      editor.commands.setContent(props.doc.content, { contentType: 'markdown', emitUpdate: false });
      editor.commands.setTextSelection(Math.min(position, editor.state.doc.content.size));
    }
    if (editor) serialized.current = editor.getMarkdown();
  }, [editor, props.doc.content, props.doc.mode]);
  useEffect(() => { editor?.setEditable(editing, false); }, [editor, editing]);
  useEffect(() => { setSlashIndex(0); }, [slash?.query]);

  const command = (name: EditorCommand) => {
    const e = editorRef.current;
    if (!e || !e.isEditable) return;
    if (name === 'bold') e.chain().focus().toggleBold().run();
    else if (name === 'italic') e.chain().focus().toggleItalic().run();
    else if (name === 'strike') e.chain().focus().toggleStrike().run();
    else if (name === 'code') e.chain().focus().toggleCode().run();
    else if (name === 'link' || name === 'image') openUrl(name);
    else blocks.find(block => block.id === name)?.action(e);
  };
  const commandRef = useRef(command); commandRef.current = command;

  useImperativeHandle(ref, () => ({
    find: () => { if (callbacks.current.doc.mode === 'source') source.current?.find(); else setFind(f => !f); },
    focus: () => { if (callbacks.current.doc.mode === 'source') source.current?.focus(); else editor?.commands.focus('end'); },
    findNext: direction => findNextRef.current(direction),
    command: name => commandRef.current(name),
  }), [editor]);

  const matches: { from: number; to: number }[] = [];
  if (editor && query && find) editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const text = node.text.toLowerCase(); let i = text.indexOf(query.toLowerCase());
    while (i !== -1) { matches.push({ from: pos + i, to: pos + i + query.length }); i = text.indexOf(query.toLowerCase(), i + query.length); }
  });
  const goMatch = (index: number) => { if (!matches.length || !editor) return; const next = (index + matches.length) % matches.length; setMatchIndex(next); editor.chain().setTextSelection(matches[next]).scrollIntoView().run(); };
  // Find next/previous opens the find bar if it isn't showing yet.
  const findNextRef = useRef<(direction: 1 | -1) => void>(() => {});
  findNextRef.current = direction => {
    if (props.doc.mode === 'source') source.current?.findNext(direction);
    else if (!find) setFind(true);
    else goMatch(matchIndex + direction);
  };

  const submitUrl = () => {
    if (!editor) return;
    if (!url && urlDialog === 'link') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setUrlDialog(null); return; }
    try {
      const parsed = new URL(url);
      if (!(urlDialog === 'image' ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:']).includes(parsed.protocol)) throw new Error();
      if (urlDialog === 'image') editor.chain().focus().setImage({ src: url, alt: parsed.pathname.split('/').pop() || 'Image' }).run();
      else if (editor.state.selection.empty && !editor.isActive('link')) editor.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
      else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
      setUrlDialog(null);
    } catch { setUrlError('Enter a complete https:// URL' + (urlDialog === 'link' ? ' or mailto: address.' : '.')); }
  };

  const blockLabel = editor?.isActive('heading') ? `Heading ${editor.getAttributes('heading').level}` : editor?.isActive('codeBlock') ? 'Code block' : editor?.isActive('taskList') ? 'Task list' : editor?.isActive('bulletList') ? 'Bullet list' : editor?.isActive('orderedList') ? 'Numbered list' : editor?.isActive('blockquote') ? 'Quote' : 'Paragraph';
  const filtered = blocks.filter(b => b.name.toLowerCase().includes(slash?.query.toLowerCase() ?? ''));
  void tick;

  const openUrl = (kind: 'link' | 'image') => { setUrl(kind === 'link' ? editor?.getAttributes('link').href || '' : ''); setUrlError(''); setUrlDialog(kind); };
  const blockItems = blocks.slice(0, 9).map(block => item(block.name, () => command(block.id), { glyph: block.icon, disabled: !editing, shortcut: shortcut(`format:${block.id}`) }));
  const insertItems = [
    item('Table', () => command('table'), { icon: Table2, shortcut: shortcut('format:table') }),
    item('Image from URL', () => command('image'), { icon: ImageIcon, shortcut: shortcut('format:image') }),
    item('Code block', () => command('codeBlock'), { icon: Code2, shortcut: shortcut('format:codeBlock') }),
    item('Divider', () => command('divider'), { icon: Minus }),
  ];
  const chain = () => editor!.chain().focus();
  const tableItems: MenuEntry[] = [{ type: 'group', label: 'Table editing', items: [
    item('Add row', () => chain().addRowAfter().run(), { icon: Rows3 }),
    item('Add column', () => chain().addColumnAfter().run(), { icon: Columns3 }),
    separator,
    item('Align cell left', () => chain().setCellAttribute('align', 'left').run(), { icon: AlignLeft }),
    item('Align cell center', () => chain().setCellAttribute('align', 'center').run(), { icon: AlignCenter }),
    item('Align cell right', () => chain().setCellAttribute('align', 'right').run(), { icon: AlignRight }),
    separator,
    item('Delete row', () => chain().deleteRow().run(), { destructive: true }),
    item('Delete column', () => chain().deleteColumn().run(), { destructive: true }),
    item('Delete table', () => chain().deleteTable().run(), { destructive: true, icon: Trash2 }),
  ] }];
  const overflow: MenuEntry[] = props.doc.mode === 'visual' ? [
    separator,
    { type: 'group', label: 'Formatting', items: [
      item('Strikethrough', () => command('strike'), { icon: Strikethrough, disabled: !editing, shortcut: shortcut('format:strike') }),
      item('Inline code', () => command('code'), { icon: Code2, disabled: !editing, shortcut: shortcut('format:code') }),
      item('Add or edit link', () => command('link'), { icon: Link2, disabled: !editing, overflow: 'link', shortcut: shortcut('format:link') }),
    ] },
    { type: 'group', label: 'Block type', items: blockItems, overflow: 'block', submenu: true },
  ] : [];

  return <div className="editor-pane">
    {props.tabLayout === 'vertical' && <aside className="sidebar-tabs" aria-label="Sidebar tabs"><div className="sidebar-titlebar" data-tauri-drag-region />{props.tabStrip}</aside>}
    <div className="editor-column">
    <div className="editor-toolbar" role="toolbar" aria-label="Editor toolbar" data-tauri-drag-region>
      {props.toolbarStart}
      {props.doc.mode === 'visual' && <div className="format-tools">
        <div className="toolbar-group block-primary"><ToolbarMenu label="Block type" className="block-select" disabled={!editing} editorMenu trigger={<>{blockLabel}<ChevronDown /></>} entries={blockItems} /></div>
        <div className="toolbar-group">
        <Tool label="Bold" action="format:bold" active={editor?.isActive('bold')} disabled={!editing} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold /></Tool>
        <Tool label="Italic" action="format:italic" active={editor?.isActive('italic')} disabled={!editing} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic /></Tool>
        <Tool className="link-primary" label="Add or edit link" action="format:link" active={editor?.isActive('link')} disabled={!editing} onClick={() => openUrl('link')}><Link2 /></Tool>
        </div>
        <div className="toolbar-group">
        <ToolbarMenu label="Insert" disabled={!editing} editorMenu trigger={<><Plus /><span>Insert</span><ChevronDown /></>} entries={insertItems} />
        {editor?.isActive('table') && <ToolbarMenu label="Table options" editorMenu trigger={<><Table2 /><ChevronDown /></>} entries={tableItems} />}
        </div>
      </div>}
      <div className="toolbar-spacer" data-tauri-drag-region />{props.toolbarEnd(overflow)}
    </div>
    {props.tabLayout === 'horizontal' && props.tabStrip}
      <div ref={area} className="editing-area" id="editor-panel" role="tabpanel" data-focus={props.focus || undefined} data-typewriter={(props.focus && typewriter) || undefined} data-focus-find={(find && props.doc.mode === 'visual') || undefined} style={props.focus ? fadeStyle(props.settings, props.doc.mode === 'visual' ? VISUAL_FADE_LINE : SOURCE_LINE) : undefined}>
        {props.recoveryNotice}
        {props.diskNotice}
        {find && props.doc.mode === 'visual' && <div className="find-bar"><Input autoFocus placeholder="Find…" aria-label="Find text" value={query} onChange={event => { setQuery(event.target.value); setMatchIndex(0); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); goMatch(matchIndex + (event.shiftKey ? -1 : 1)); } if (event.key === 'Escape') { event.preventDefault(); setFind(false); } }} /><span>{matches.length ? (matchIndex + 1) + ' of ' + matches.length : query ? 'No matches' : ''}</span><Tool label="Previous match" onClick={() => goMatch(matchIndex - 1)}><ArrowUp /></Tool><Tool label="Next match" onClick={() => goMatch(matchIndex + 1)}><ArrowDown /></Tool><Tool label="Close search" onClick={() => setFind(false)}><X /></Tool></div>}
        {issues.length > 0 && props.doc.mode === 'visual' && <div className="syntax-notice" role="status"><span><strong>Read-only:</strong> Using the visual editor will remove unsupported content. {summarizeVisualIssues(issues)}</span><Button variant="ghost" onClick={props.onVisualAnyway}>Edit Anyway</Button><Button variant="ghost" onClick={props.onMode}>Edit in Source</Button></div>}
        {props.doc.mode === 'visual' ? <div ref={scroller} className="document-scroll"><EditorContent editor={editor} />{editor && editing && <TableHoverOverlay editor={editor} />}</div> : <SourceEditor ref={source} content={props.doc.content} dark={props.dark} lineNumbers={props.lineNumbers} focus={props.focus} typewriter={typewriter} onChange={props.onChange} undo={props.undo} redo={props.redo} />}
      </div>
    {props.statusBar}
    </div>
    {slash && editing && <div className="popover slash-menu" style={{ left: Math.min(slash.x, window.innerWidth - 310), top: Math.min(slash.y, window.innerHeight - 410) }} role="listbox" aria-label="Insert a block"><div className="menu-caption">Insert block</div>{filtered.length ? filtered.map((block, index) => <Button variant="ghost" role="option" aria-selected={index === slashIndex} className={index === slashIndex ? 'selected' : ''} key={block.name} onMouseDown={event => event.preventDefault()} onClick={() => { if (editor) { editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run(); block.action(editor); } setSlash(null); }}><span className="block-glyph">{block.icon}</span><span><strong>{block.name}</strong><small>{block.hint}</small></span></Button>) : <p>No matching blocks</p>}<div className="menu-foot">↑ ↓ navigate <span>↵ insert</span></div></div>}
    <Dialog open={urlDialog !== null} onOpenChange={open => { if (!open) { setUrlDialog(null); editor?.commands.focus(); } }}>
      <DialogContent finalFocus={false}>
        <form className="url-form" onSubmit={event => { event.preventDefault(); submitUrl(); }}>
          <DialogHeader><DialogTitle>{urlDialog === 'link' ? 'Edit link' : 'Insert image'}</DialogTitle><DialogDescription>{urlDialog === 'link' ? 'Enter a URL. Leave it empty to remove the link.' : 'Enter the direct URL of an image.'}</DialogDescription></DialogHeader>
          <Input autoFocus aria-label="URL" placeholder="https://…" value={url} onChange={event => setUrl(event.target.value)} aria-invalid={!!urlError} />
          {urlError && <p className="error-text" role="alert">{urlError}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => { setUrlDialog(null); editor?.commands.focus(); }}>Cancel</Button><Button type="submit">{urlDialog === 'link' ? 'Apply' : 'Insert'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
});
