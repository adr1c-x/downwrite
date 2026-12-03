import { Extension, type Attributes } from '@tiptap/core';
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
    StarterKit.configure({ undoRedo: false, underline: false, link: { openOnClick: false, autolink: true, protocols: ['https', 'http', 'mailto'] } }),
    Table.configure({ resizable: true, renderWrapper: true, cellMinWidth: 64 }), TableRow,
    // GFM represents a single inline paragraph per cell, without merged cells.
    TableCell.extend({ content: 'paragraph', addAttributes() { const attrs: Attributes = this.parent?.() ?? {}; return { ...attrs, colwidth: { ...attrs.colwidth, default: [160] } }; } }),
    TableHeader.extend({ content: 'paragraph', addAttributes() { const attrs: Attributes = this.parent?.() ?? {}; return { ...attrs, colwidth: { ...attrs.colwidth, default: [160] } }; } }),
    TaskList, TaskItem.configure({ nested: true }), Image.configure({ inline: false }),
    Placeholder.configure({ placeholder: "Type / to insert a block" }),
    Markdown.configure({ markedOptions: { gfm: true } }),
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

export function sourceOnlyReason(content: string): string | null {
  if (/^---\r?\n[\s\S]+?\r?\n(?:---|\.\.\.)\s*(?:\n|$)/.test(content)) return 'YAML front matter';
  // Protect Markdown constructs outside the visual schema from normalization.
  const prose = content.replace(/(^|\n)\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, '').replace(/(`+)[^`]*?\1/g, '');
  if (/<[!?]|<\/?[a-z][\w-]*(?:\s[^<>]*|\s*\/?)>/i.test(prose)) return 'embedded HTML';
  if (/^\[\^[^\]]+\]:/m.test(content) || /\[\^[^\]]+\]/.test(content)) return 'footnotes';
  if (/^\$\$|\\\[|\\\(/m.test(content)) return 'math notation';
  return null;
}
