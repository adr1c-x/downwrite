import type { Settings } from './settings';

export type EditMode = 'visual' | 'source';
export type Theme = 'system' | 'light' | 'dark';
export type TabLayout = 'horizontal' | 'vertical';

export interface DiskDocument {
  name: string;
  path: string | null;
  content: string;
  version: string | null;
  lineEnding: 'lf' | 'crlf';
  bom: boolean;
}

export interface DocumentState extends DiskDocument {
  id: string;
  savedContent: string;
  mode: EditMode;
  /** The person chose to edit visually although the visual editor can't keep everything in this file. */
  visualAnyway?: boolean;
  /** Another app changed (version) or removed (null) the file while this tab had edits; the banner asks what to do. */
  external?: { version: string | null; error?: string };
}

export interface Session {
  documents: DocumentState[];
  activeId: string;
  theme: Theme;
  tabLayout: TabLayout;
  /** Line numbers in Markdown source; off unless chosen. */
  lineNumbers?: boolean;
  /** Preferences from the Settings dialog; missing in sessions from older versions. */
  settings?: Settings;
}

export interface FileFailure { kind: string; message: string }
/** A tab whose file was removed counts as unsaved, so closing it still asks. */
export const isDirty = (doc: DocumentState) => doc.content !== doc.savedContent || doc.external?.version === null;
export const makeDocument = (data: Partial<DiskDocument> = {}): DocumentState => ({
  id: crypto.randomUUID(), name: 'Untitled.md', path: null,
  content: '', savedContent: '', version: null, mode: 'visual', lineEnding: 'lf', bom: false,
  ...data, ...(data.content !== undefined ? { savedContent: data.content } : {}),
});
