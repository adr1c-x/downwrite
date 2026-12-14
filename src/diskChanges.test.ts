import { describe, expect, it } from 'vitest';
import { resolveDiskChange } from './diskChanges';
import { isDirty, makeDocument } from './types';
import type { DiskChange } from './files';

const open = (content: string) => makeDocument({ name: 'note.md', path: '/notes/note.md', content, version: 'v1' });
const changed = (content: string, version = 'v2'): DiskChange => ({ path: '/notes/note.md', version, document: { name: 'note.md', path: '/notes/note.md', content, version, lineEnding: 'lf', bom: false }, error: null });
const removed: DiskChange = { path: '/notes/note.md', version: null, document: null, error: null };

describe('resolveDiskChange', () => {
  it('reloads a tab without edits', () => {
    const { doc, outcome } = resolveDiskChange(open('old'), changed('new'));
    expect(outcome).toBe('reloaded');
    expect(doc).toMatchObject({ content: 'new', savedContent: 'new', version: 'v2' });
    expect(isDirty(doc)).toBe(false);
  });

  it('keeps edits and flags the tab once', () => {
    const edited = { ...open('old'), content: 'mine' };
    const first = resolveDiskChange(edited, changed('theirs'));
    expect(first.outcome).toBe('flagged');
    expect(first.doc).toMatchObject({ content: 'mine', version: 'v1', external: { version: 'v2' } });
    expect(resolveDiskChange(first.doc, changed('theirs')).outcome).toBe('none');
    expect(resolveDiskChange(first.doc, changed('theirs again', 'v3')).outcome).toBe('flagged');
  });

  it('settles when the disk already has the same text', () => {
    const edited = { ...open('old'), content: 'same' };
    const { doc, outcome } = resolveDiskChange(edited, changed('same'));
    expect(outcome).toBe('none');
    expect(isDirty(doc)).toBe(false);
    expect(doc.version).toBe('v2');
  });

  it('treats a removed file as unsaved, even without edits', () => {
    const { doc, outcome } = resolveDiskChange(open('text'), removed);
    expect(outcome).toBe('flagged');
    expect(doc.content).toBe('text');
    expect(isDirty(doc)).toBe(true);
  });

  it('flags a file that can no longer be opened', () => {
    const { doc, outcome } = resolveDiskChange(open('text'), { ...removed, version: 'v2', error: 'This file is not UTF-8 text.' });
    expect(outcome).toBe('flagged');
    expect(doc.external).toEqual({ version: 'v2', error: 'This file is not UTF-8 text.' });
  });

  it('clears the flag when the file returns to the version the tab holds', () => {
    const flagged = { ...open('old'), content: 'mine', external: { version: 'v2' } };
    expect(resolveDiskChange(flagged, changed('old', 'v1')).doc.external).toBeUndefined();
  });

  it('reloads a removed file that comes back, when the tab has no edits', () => {
    const flagged = { ...open('text'), external: { version: null } };
    expect(resolveDiskChange(flagged, changed('restored')).outcome).toBe('reloaded');
  });
});
