import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import { editorExtensions, looksLikeMarkdown, summarizeVisualIssues, visualEditIssues } from './extensions';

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
  it('lists only syntax the visual editor would change, with lines', () => {
    const labels = (content: string) => visualEditIssues(content).map(issue => issue.label);
    expect(labels('---\ntitle: Note\n---\n# Hello')).toEqual(['YAML front matter']);
    expect(labels('A comment <!-- keep me -->')).toEqual(['HTML (comments)']);
    expect(labels('Note[^1]\n\n[^1]: Footnote')).toEqual(['footnotes']);
    expect(labels('<video src="movie.mp4"></video>')).toEqual(['HTML (<video>)']);
    expect(labels('Inline \\( x^2 \\) math')).toEqual(['LaTeX math written as \\( … \\)']);
    for (const kept of ['# Hello\n\n**World**', '```html\n<div>example</div>\n```', 'An inline `<video>` example', '<https://example.com>',
      'Text in \\[`devops-workflow.md`\\]', '<initiative>', 'List<string> and a < b', '$$\nx^2\n$$', 'Escaped \\<div> tag'])
      expect(labels(kept)).toEqual([]);
  });
  it('summarizes issues by count and the first element', () => {
    const summary = (content: string) => summarizeVisualIssues(visualEditIssues(content));
    expect(summary('Intro\n\n<br>')).toBe('HTML (<br> on line 3) would be removed.');
    expect(summary('---\ntitle: x\n---\n')).toBe('YAML front matter on line 1 would be removed.');
    expect(summary('a\n<div>\nb[^1] c[^2]\n\n[^1]: x\n<kbd>K</kbd>\n<!-- y -->')).toBe('6 unsupported elements, including HTML (<div> on line 2), would be removed.');
    expect(summary('Note[^1]\n\n<!-- y -->')).toBe('2 unsupported elements, including a footnote ([^1] on line 1), would be removed.');
  });
  it('saves text as written instead of as HTML entities', () => {
    for (const markdown of ['**Generalizes** `project-planning/ado`\nText in \\[`devops-workflow.md`\\] ([devops-workflow.md](http://devops-workflow.md))\n<initiative>',
      'Text <initiative> inline', 'List<string> type, a < b > c & d', 'Escaped \\<div> tag and \\&amp; entity'])
      expect(editorFor(markdown).getMarkdown()).toBe(markdown);
    expect(editorFor('Ends here\n\n\n\n').getMarkdown()).toBe('Ends here');
  });
  it('keeps escapes that stop text from becoming a heading, list, quote or rule', () => {
    for (const markdown of ['\\# not a heading', '1986\\. A great year', '\\- not a list', '\\+ not a list', '\\> not a quote', 'Line one\n\\===', '#hashtag stays', '2 + 2 - 1'])
      expect(editorFor(markdown).getMarkdown()).toBe(markdown);
    const editor = editorFor('# Real heading\n\n- real list');
    expect(editor.getMarkdown()).toBe('# Real heading\n\n- real list'); editor.destroy();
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
