import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, keymap, lineNumbers, drawSelection } from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle, bracketMatching } from '@codemirror/language';
import { search, searchKeymap, openSearchPanel, findNext, findPrevious, searchPanelOpen } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { followCaret } from './focus';

export interface SourceHandle { find: () => void; findNext: (direction: 1 | -1) => void; focus: () => void }
interface Props { content: string; dark: boolean; lineNumbers: boolean; focus: boolean; typewriter: boolean; onChange: (content: string) => void; undo: () => void; redo: () => void }

/* A writer's view of the Markdown: the same centered page as the visual editor,
   set in monospace so tables line up, with the markup characters dimmed so
   the words come first. */
const theme = (dark: boolean) => EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--paper)', color: 'var(--text)' },
  // The text column is centered at the visual editor's page width (see .document-scroll),
  // so switching modes keeps the words in place. Line numbers, when shown, sit beside it.
  '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--source-font)', fontSize: '15px', lineHeight: '1.75', justifyContent: 'center', padding: '0 44px' },
  '.cm-content': { flex: '0 1 850px', minWidth: '0', padding: '40px 0 100px', caretColor: 'var(--primary)' },
  '.cm-line': { padding: '0' },
  // CodeMirror already offsets gutters by the content's top padding.
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--text-muted)', border: 'none', paddingRight: '16px', fontSize: '12px' },
  // Numbers share the text's line height so they sit on the first line of each paragraph.
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '32px', padding: '0', lineHeight: '26.25px' },
  '.cm-cursor': { borderLeftColor: 'var(--primary)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--selection)' },
  '.cm-panels': { backgroundColor: 'var(--chrome)', color: 'var(--text)', fontFamily: 'var(--ui-font)' },
  '.cm-panels-top': { borderBottom: '1px solid var(--hairline)' },
  '.cm-search': { fontSize: 'var(--ui-size)' },
  '.cm-search input, .cm-search button': { fontFamily: 'var(--ui-font)', fontSize: 'var(--ui-size)' },
  '.cm-search input': { background: 'var(--paper)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--control-radius)', padding: '3px 8px' },
  '.cm-searchMatch': { backgroundColor: 'var(--brand-bg)' },
  '.cm-searchMatch-selected': { backgroundColor: 'var(--selection)' },
}, { dark });

/** Focus Mode (see focus.ts): marks the editing area while a selection or search
    should lift the fade, and moves the fade with the caret when it isn't centered. */
const focusFade = (typewriter: boolean) => ViewPlugin.define(view => {
  let frame = 0;
  const region = () => view.dom.closest<HTMLElement>('.editing-area');
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const area = region(); if (!area) return;
      const { main } = view.state.selection;
      area.toggleAttribute('data-focus-lifted', !main.empty || searchPanelOpen(view.state));
      const caret = typewriter ? null : view.coordsAtPos(main.head);
      if (caret) followCaret(area, view.scrollDOM, caret);
    });
  };
  const scrolled = () => { if (!typewriter) sync(); };
  view.scrollDOM.addEventListener('scroll', scrolled, { passive: true });
  sync();
  return {
    update: sync,
    destroy() {
      cancelAnimationFrame(frame); view.scrollDOM.removeEventListener('scroll', scrolled);
      const area = region(); area?.removeAttribute('data-focus-lifted'); area?.style.removeProperty('--focus-y');
    },
  };
});

/** Typewriter scrolling: every edit or caret move scrolls the caret's line to the middle.
    Pointer selections wait for the button to come up, so a drag doesn't move under it. */
const centerHead = (view: EditorView) => view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' }) });
const typewriterScrolling: Extension = [
  // Room above the first line and below the last, so either can reach the middle.
  EditorView.theme({ '&.cm-editor .cm-content': { paddingTop: '50vh', paddingBottom: '50vh' } }),
  EditorState.transactionExtender.of(tr => (tr.docChanged || tr.selection) && !tr.isUserEvent('select.pointer')
    ? { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) } : null),
  EditorView.domEventHandlers({ mouseup: (_event, view) => { requestAnimationFrame(() => centerHead(view)); return false; } }),
];

const focusExtensions = (focus: boolean, typewriter: boolean): Extension => focus ? [focusFade(typewriter), typewriter ? typewriterScrolling : []] : [];

const markdownStyle = HighlightStyle.define([
  // Markup characters: # * _ ` > - [ ] and link punctuation.
  { tag: tags.processingInstruction, color: 'var(--text-muted)' },
  { tag: [tags.url, tags.contentSeparator, tags.meta, tags.comment], color: 'var(--text-muted)' },
  { tag: tags.heading, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.monospace, tags.quote], color: 'var(--text-secondary)' },
]);

export default forwardRef<SourceHandle, Props>(function SourceEditor(props, ref) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const callbacks = useRef(props); callbacks.current = props;
  const themeSlot = useRef(new Compartment());
  const gutterSlot = useRef(new Compartment());
  const focusSlot = useRef(new Compartment());
  const updating = useRef(false);

  useImperativeHandle(ref, () => ({
    find: () => { if (view.current) openSearchPanel(view.current); },
    findNext: direction => { if (view.current) (direction > 0 ? findNext : findPrevious)(view.current); },
    focus: () => view.current?.focus(),
  }), []);

  useEffect(() => {
    const editor = new EditorView({
      parent: parent.current!,
      state: EditorState.create({ doc: callbacks.current.content, extensions: [
        gutterSlot.current.of(callbacks.current.lineNumbers ? lineNumbers() : []), drawSelection(), bracketMatching(), markdown({ base: markdownLanguage }),
        syntaxHighlighting(markdownStyle), search({ top: true }), EditorView.lineWrapping,
        themeSlot.current.of(theme(callbacks.current.dark)),
        focusSlot.current.of(focusExtensions(callbacks.current.focus, callbacks.current.typewriter)),
        keymap.of([
          { key: 'Mod-z', run: () => { callbacks.current.undo(); return true; } },
          { key: 'Mod-Shift-z', run: () => { callbacks.current.redo(); return true; } },
          { key: 'Mod-y', run: () => { callbacks.current.redo(); return true; } },
          ...searchKeymap, ...defaultKeymap, indentWithTab,
        ]),
        EditorView.contentAttributes.of({ 'aria-label': 'Markdown source', spellcheck: 'true', autocorrect: 'off' }),
        EditorView.updateListener.of(update => { if (update.docChanged && !updating.current) callbacks.current.onChange(update.state.doc.toString()); }),
      ] }),
    });
    view.current = editor;
    return () => { editor.destroy(); view.current = null; };
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== props.content) {
      updating.current = true;
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: props.content }, selection: { anchor: Math.min(editor.state.selection.main.anchor, props.content.length) } });
      updating.current = false;
    }
  }, [props.content]);
  useEffect(() => { view.current?.dispatch({ effects: themeSlot.current.reconfigure(theme(props.dark)) }); }, [props.dark]);
  useEffect(() => { view.current?.dispatch({ effects: gutterSlot.current.reconfigure(props.lineNumbers ? lineNumbers() : []) }); }, [props.lineNumbers]);
  useEffect(() => {
    const editor = view.current; if (!editor) return;
    editor.dispatch({ effects: focusSlot.current.reconfigure(focusExtensions(props.focus, props.typewriter)) });
    if (props.focus && props.typewriter) requestAnimationFrame(() => centerHead(editor));
  }, [props.focus, props.typewriter]);

  return <div className="source-editor" ref={parent} />;
});
