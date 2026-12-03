import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import { editorExtensions, looksLikeMarkdown, sourceOnlyReason } from './extensions';

function editorFor(content: string) { return new Editor({ extensions: editorExtensions(), content, contentType: 'markdown' }); }

describe('the actual Tiptap Markdown schema', () => {
  it('round-trips editable GFM tables, escaped pipes, marks, and alignment', () => {
    const editor = editorFor('| Name | Value |\n| :--- | ---: |\n| **Downwrite** | a \\| b |');
    expect(editor.getHTML()).toContain('<table'); expect(editor.getHTML()).toContain('<strong>Downwrite</strong>');
    const markdown = editor.getMarkdown();
    const roundtrip = editorFor(markdown);
    expect(roundtrip.getJSON()).toEqual(editor.getJSON());
    expect(markdown).toContain('\\|'); expect(markdown).toContain('---:');
    editor.destroy(); roundtrip.destroy();
  });
  it('persists table structure changes as Markdown', () => {
    const editor = editorFor('| A | B |\n| --- | --- |\n| 1 | 2 |');
    editor.commands.setTextSelection(3);
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(editor.commands.addColumnAfter()).toBe(true);
    const next = editorFor(editor.getMarkdown());
    const table = next.getJSON().content!.find(node => node.type === 'table')! as JSONContent;
    expect(table.content).toHaveLength(3); expect(table.content![0].content).toHaveLength(3);
    editor.destroy(); next.destroy();
  });
  it('round-trips task lists, code, image URLs, and links', () => {
    const editor = editorFor('# Hello\n\n- [x] Done\n- [ ] Next\n\n```ts\nconst x = 1;\n```\n\n[Link](https://example.com)\n\n![Image](https://example.com/image.png)');
    const next = editorFor(editor.getMarkdown());
    expect(next.getJSON()).toEqual(editor.getJSON()); editor.destroy(); next.destroy();
  });
  it('keeps column widths out of Markdown and resets them on load', () => {
    const editor = editorFor('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const markdown = editor.getMarkdown();
    editor.commands.setTextSelection(3);
    editor.commands.setCellAttribute('colwidth', [280]);
    expect(editor.getMarkdown().trim()).toBe(markdown.trim());
    const next = editorFor(markdown);
    const table = next.getJSON().content![0] as JSONContent;
    expect(table.content![0].content![0].attrs!.colwidth).toEqual([160]);
    editor.destroy(); next.destroy();
  });
  it('guards source-only syntax against lossy visual edits', () => {
    expect(sourceOnlyReason('---\ntitle: Note\n---\n# Hello')).toBe('YAML front matter');
    expect(sourceOnlyReason('A comment <!-- keep me -->')).toBe('embedded HTML');
    expect(sourceOnlyReason('Note[^1]\n\n[^1]: Footnote')).toBe('footnotes');
    expect(sourceOnlyReason('# Hello\n\n**World**')).toBeNull();
    expect(sourceOnlyReason('```html\n<div>example</div>\n```')).toBeNull();
    expect(sourceOnlyReason('An inline `<video>` example')).toBeNull();
    expect(sourceOnlyReason('<https://example.com>')).toBeNull();
    expect(sourceOnlyReason('<video src="movie.mp4"></video>')).toBe('embedded HTML');
  });
});

function paste(editor: Editor, data: Record<string, string>) {
  const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { types: Object.keys(data), getData: (type: string) => data[type] ?? '' } });
  let handled = false;
  editor.view.someProp('handlePaste', f => { handled = f(editor.view, event, editor.state.doc.slice(0)) || handled; return handled; });
  return handled;
}

describe('pasting Markdown into the visual editor', () => {
  it('formats pasted plain-text Markdown instead of escaping it', () => {
    const editor = new Editor({ extensions: editorExtensions(), content: '', contentType: 'markdown' });
    expect(paste(editor, { 'text/plain': '## Plan\n\n- **Ship** it\n- Test it' })).toBe(true);
    expect(editor.getHTML()).toContain('<h2>Plan</h2>'); expect(editor.getHTML()).toContain('<strong>Ship</strong>');
    expect(editor.getMarkdown()).not.toContain('\\#');
    editor.destroy();
  });
  it('leaves rich HTML, plain prose, and code blocks to the default paste', () => {
    const editor = editorFor('```\ncode\n```');
    expect(paste(editor, { 'text/plain': '## Plan', 'text/html': '<p>## Plan</p>' })).toBe(false);
    expect(paste(editor, { 'text/plain': 'Just a sentence.' })).toBe(false);
    editor.commands.setTextSelection(2);
    expect(paste(editor, { 'text/plain': '## Plan' })).toBe(false);
    editor.destroy();
  });
  it('detects Markdown syntax', () => {
    expect(looksLikeMarkdown('# Title')).toBe(true); expect(looksLikeMarkdown('text with **bold**')).toBe(true);
    expect(looksLikeMarkdown('1. First')).toBe(true); expect(looksLikeMarkdown('Plain words, nothing more.')).toBe(false);
  });
});
