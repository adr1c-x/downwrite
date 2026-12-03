import { Extension, type Attributes, type JSONContent } from '@tiptap/core';
import Paragraph from '@tiptap/extension-paragraph';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
import { Plugin, type Transaction } from '@tiptap/pm/state';

/** Whether pasted plain text uses Markdown syntax that should become formatting. */
export function looksLikeMarkdown(text: string) {
  return /^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\|.*\||(?:[-*_]\s*){3,}$)/m.test(text)
    || /\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`|!?\[[^\]\n]*\]\([^)\s]+\)/.test(text);
}

export function isMarkdownContentChange(transaction: Transaction) {
  if (!transaction.docChanged) return false;
  const withoutWidths = (key: string, value: unknown) => key === 'colwidth' ? undefined : value;
  return JSON.stringify(transaction.before.toJSON(), withoutWidths) !== JSON.stringify(transaction.doc.toJSON(), withoutWidths);
}

export function editorExtensions(undo: () => void = () => {}, redo: () => void = () => {}) {
  return [
    StarterKit.configure({ undoRedo: false, underline: false, paragraph: false, link: { openOnClick: false, autolink: true, protocols: ['https', 'http', 'mailto'] } }),
    Table.configure({ resizable: true, renderWrapper: true, cellMinWidth: 64 }), TableRow,
    // GFM represents a single inline paragraph per cell, without merged cells.
    TableCell.extend({ content: 'paragraph', addAttributes() { const attrs: Attributes = this.parent?.() ?? {}; return { ...attrs, colwidth: { ...attrs.colwidth, default: [160] } }; } }),
    TableHeader.extend({ content: 'paragraph', addAttributes() { const attrs: Attributes = this.parent?.() ?? {}; return { ...attrs, colwidth: { ...attrs.colwidth, default: [160] } }; } }),
    DownwriteParagraph,
    TaskList, TaskItem.configure({ nested: true }), Image.configure({ inline: false }),
    Placeholder.configure({ placeholder: "Type / to insert a block" }),
    DownwriteMarkdown.configure({ markedOptions: { gfm: true } }),
    Extension.create({
      name: 'downwriteMarkdownPaste',
      addProseMirrorPlugins() {
        const editor = this.editor;
        return [new Plugin({ props: {
          // Plain-text pastes are Markdown in a Markdown editor; rich HTML pastes keep ProseMirror's handling.
          handlePaste: (view, event) => {
            const data = event.clipboardData;
            const text = data?.getData('text/plain');
            const fromCodeEditor = data?.types.includes('vscode-editor-data');
            if (!text || (data!.types.includes('text/html') && !fromCodeEditor) || !looksLikeMarkdown(text)) return false;
            if (view.state.selection.$from.parent.type.spec.code || editor.isActive('table')) return false;
            return editor.commands.insertContent(text, { contentType: 'markdown' });
          },
        } })];
      },
    }),
    Extension.create({
      name: 'downwriteHistory',
      addKeyboardShortcuts() {
        return { 'Mod-z': () => { undo(); return true; }, 'Mod-Shift-z': () => { redo(); return true; }, 'Mod-y': () => { redo(); return true; } };
      },
    }),
  ];
}

/** HTML element names. Other tag-shaped text, like `<initiative>` or `List<string>`, stays plain text in the visual editor. */
const HTML_ELEMENTS = new Set(('a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption center cite code col colgroup '
  + 'data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html '
  + 'i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p param picture pre '
  + 'progress q rp rt ruby s samp script section select slot small source span strike strong style sub summary sup svg table tbody td template textarea '
  + 'tfoot th thead time title tr track tt u ul var video wbr').split(' '));
const HTML_START = /<(!--|![a-z]|!\[CDATA\[|\?|\/?([a-z][a-z0-9-]*)(?=[\s/>]|$))/gi;

/** Something in a file that the visual editor can't keep as written. */
export interface VisualIssue { label: string; effect: string; lines: number[] }

/** Lists what editing `content` in the visual editor would change, so the person can decide whether to go ahead. */
export function visualEditIssues(content: string): VisualIssue[] {
  const issues: VisualIssue[] = [];
  const lineAt = (index: number) => content.slice(0, index).split('\n').length;
  // Code keeps its text in the visual editor; blank it out without moving line numbers.
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  const prose = content.replace(/(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, blank).replace(/(`+)[^`]*?\1/g, blank);
  const find = (pattern: RegExp, text = prose) => [...text.matchAll(pattern)].filter(m => text[m.index - 1] !== '\\');

  const frontMatter = /^---\r?\n[\s\S]+?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(content);
  if (frontMatter) issues.push({ label: 'YAML front matter', effect: 'turns into a heading', lines: [1] });

  const html = find(HTML_START, frontMatter ? blank(frontMatter[0]) + prose.slice(frontMatter[0].length) : prose)
    .filter(m => !m[2] || HTML_ELEMENTS.has(m[2].toLowerCase()));
  if (html.length) {
    const names = [...new Set(html.map(m => m[2] ? `<${m[2].toLowerCase()}>` : m[1] === '!--' ? 'comments' : m[0]))];
    issues.push({ label: `HTML (${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''})`, effect: 'is removed', lines: html.map(m => lineAt(m.index)) });
  }

  const footnotes = find(/\[\^[^\]\s]+\]/g);
  if (footnotes.length) issues.push({ label: 'footnotes', effect: 'stop working as footnotes', lines: footnotes.map(m => lineAt(m.index)) });

  const math = find(/\\\([^\n]*?\\\)/g);
  if (math.length) issues.push({ label: 'LaTeX math written as \\( … \\)', effect: 'loses its backslashes', lines: math.map(m => lineAt(m.index)) });

  return issues.map(issue => ({ ...issue, lines: [...new Set(issue.lines)] }));
}

/** "footnotes on lines 4 and 9 turn into links; …" */
export function describeVisualIssues(issues: VisualIssue[]) {
  return issues.map(({ label, effect, lines }) => {
    const shown = lines.slice(0, 3).map(String);
    const where = lines.length > 3 ? `${shown.join(', ')} and ${lines.length - 3} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0];
    return `${label} on line${lines.length > 1 ? 's' : ''} ${where} ${effect}`;
  }).join('; ');
}

/** Whether the visual editor would change `<` here on the next load: an HTML tag, comment, declaration or autolink. */
function startsMarkup(rest: string) {
  if (/^<(?:[!?]|[a-z][a-z0-9+.-]{1,31}:[^\s<>]*>|[^\s<>@]+@[^\s<>]+>)/i.test(rest)) return true;
  const tag = /^<\/?([a-z][a-z0-9-]*)(?=[\s/>]|$)/i.exec(rest);
  return !!tag && HTML_ELEMENTS.has(tag[1].toLowerCase());
}

/**
 * Text as Markdown. Tiptap writes every `<`, `>` and `&` as an HTML entity (`&lt;`), which rewrites files
 * the person didn't touch. Escape them only where the next load would read them as markup.
 */
export function escapeMarkdownText(text: string) {
  return text.replace(/([\\`*_[\]~])/g, '\\$1')
    .replace(/&(?=#?[a-z0-9]+;)/gi, '\\&')
    .replace(/</g, (lt, index: number) => startsMarkup(text.slice(index)) ? '\\<' : lt);
}

/** Escapes paragraph lines that would otherwise load as a heading, list, quote or rule (`\# not a heading`, `1986\. was`). */
export function escapeBlockStarts(markdown: string) {
  return markdown.split('\n').map(line => line
    .replace(/^( {0,3})(#{1,6}(?=[ \t]|$)|>|[-+](?=[ \t]|$)|=+[ \t]*$)/, '$1\\$2')
    .replace(/^( {0,3}\d{1,9})([.)])(?=[ \t]|$)/, '$1\\$2')).join('\n');
}

const DownwriteMarkdown = Markdown.extend({
  onBeforeCreate(event) {
    this.parent?.(event);
    type Manager = { codeTypes: Set<string>; encodeTextForMarkdown: (text: string, node: JSONContent, parent?: JSONContent) => string };
    const manager = this.storage.manager as unknown as Manager;
    manager.encodeTextForMarkdown = (text, node, parent) => {
      const inCode = (parent?.type && manager.codeTypes.has(parent.type)) || (node.marks ?? []).some(mark => manager.codeTypes.has(typeof mark === 'string' ? mark : mark.type));
      return inCode ? text : escapeMarkdownText(text);
    };
    // Trailing blank lines load as empty paragraphs, which Tiptap writes as `&nbsp;`.
    const getMarkdown = this.editor.getMarkdown;
    this.editor.getMarkdown = () => getMarkdown().replace(/(?:\s*&nbsp;)+\s*$/, '');
  },
});

const DownwriteParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    const markdown = this.parent?.(node, helpers, context) ?? '';
    return markdown === '&nbsp;' ? markdown : escapeBlockStarts(markdown);
  },
});
