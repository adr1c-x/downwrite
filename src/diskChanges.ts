import type { DiskChange } from './files';
import type { DocumentState } from './types';

/** reloaded: the tab took the disk text; flagged: the banner should ask; none: nothing to show. */
export type DiskOutcome = 'none' | 'reloaded' | 'flagged';

/** Decides what a change made by another app does to an open tab. Tabs without
    unsaved edits follow the file; tabs with edits keep them and ask. */
export function resolveDiskChange(doc: DocumentState, change: DiskChange): { doc: DocumentState; outcome: DiskOutcome } {
  if (change.version === doc.version) return { doc: doc.external ? { ...doc, external: undefined } : doc, outcome: 'none' };
  const disk = change.document;
  const fromDisk = disk && { version: disk.version, lineEnding: disk.lineEnding, bom: disk.bom, savedContent: disk.content, external: undefined };
  // The file now holds exactly this text (another app saved it, or only line endings changed).
  if (disk && disk.content === doc.content) return { doc: { ...doc, ...fromDisk }, outcome: 'none' };
  if (disk && doc.content === doc.savedContent) return { doc: { ...doc, ...fromDisk, content: disk.content }, outcome: 'reloaded' };
  if (doc.external && doc.external.version === change.version) return { doc, outcome: 'none' };
  return { doc: { ...doc, external: { version: change.version, ...change.error ? { error: change.error } : {} } }, outcome: 'flagged' };
}
