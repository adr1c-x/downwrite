import { invoke, isTauri } from '@tauri-apps/api/core';
import type { DiskDocument, DocumentState, Session } from './types';

export const desktop = isTauri();
const handles = new Map<string, FileSystemFileHandle>();
const SESSION_KEY = 'downwrite.session.v1';
export function failureMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return typeof error === 'string' ? error : 'The operation could not be completed.';
}

export async function openFiles(): Promise<DiskDocument[]> {
  if (desktop) return invoke('open_documents');
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.md,.markdown,.mdown,.txt'; input.multiple = true;
    input.onchange = async () => resolve(await Promise.all(Array.from(input.files ?? []).map(async file => {
      const raw = await file.text();
      return { name: file.name, path: null, content: raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), version: null, lineEnding: raw.includes('\r\n') ? 'crlf' as const : 'lf' as const, bom: raw.startsWith('\uFEFF') };
    })));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function saveFile(doc: DocumentState, saveAs = false, force = false): Promise<DiskDocument | null> {
  if (desktop) return invoke('save_document', {
    path: doc.path, name: doc.name, content: doc.content, expectedVersion: doc.version,
    lineEnding: doc.lineEnding, bom: doc.bom, saveAs, force,
  });
  const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
  let handle = handles.get(doc.id);
  const text = (doc.bom ? '\uFEFF' : '') + (doc.lineEnding === 'crlf' ? doc.content.replace(/\n/g, '\r\n') : doc.content);
  if (picker) {
    try {
      if (!handle || saveAs) handle = await picker({ suggestedName: doc.name, types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }] });
      const writable = await handle.createWritable();
      await writable.write(text); await writable.close();
      handles.set(doc.id, handle);
      return { ...doc, name: handle.name, path: null, version: null };
    } catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return null; throw error; }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = doc.name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { ...doc, path: null, version: null };
}

/** What is on disk for an open file: version is null when it was removed, document is null when it can't be opened. */
export interface DiskChange { path: string; version: string | null; document: DiskDocument | null; error: string | null }
export interface WatchedDocument { path: string; version: string | null }
export const watchedDocuments = (docs: DocumentState[]): WatchedDocument[] => docs.flatMap(doc => doc.path ? [{ path: doc.path, version: doc.version }] : []);
/** Tells the backend which files to watch for changes by other apps; it reports them as `document-changed`. */
export const watchDocuments = (documents: WatchedDocument[]): Promise<void> => desktop ? invoke('watch_documents', { documents }) : Promise.resolve();
/** Files that differ from the versions given, such as after another app saved them. */
export const checkDocuments = (documents: WatchedDocument[]): Promise<DiskChange[]> => desktop && documents.length ? invoke('check_documents', { documents }) : Promise.resolve([]);

export const reloadFile = (path: string): Promise<DiskDocument> => invoke('reload_document', { path });

/** Recently opened and saved files, newest first. Desktop only; the backend keeps the list. */
export interface RecentFile { path: string; name: string }
export const recentFiles = (): Promise<RecentFile[]> => desktop ? invoke('recent_files') : Promise.resolve([]);
export const openRecent = (path: string): Promise<DiskDocument> => invoke('open_recent', { path });
export const clearRecent = (): Promise<void> => invoke('clear_recent');

/** Files opened from outside the app (Explorer, the taskbar jump list). */
export interface OpenedFiles { documents: DiskDocument[]; errors: string[] }
export const takeLaunchFiles = (): Promise<OpenedFiles> => invoke('take_launch_files');

/** Asks macOS to open Markdown files with Downwrite; the system confirms with the user.
    Windows doesn't let apps do this, so its Default apps settings page opens instead. */
export const makeDefaultMarkdownApp = (): Promise<'already' | 'changed' | 'declined' | 'opened'> => invoke('make_default_markdown_app');

/** Pages linked from Settings > About. The backend holds the URLs. */
export type ProjectLink = 'website' | 'source' | 'releases' | 'license';
const projectLinks: Record<ProjectLink, string> = {
  website: 'https://adr1c-x.github.io/downwrite/', source: 'https://github.com/adr1c-x/downwrite',
  releases: 'https://github.com/adr1c-x/downwrite/releases', license: 'https://github.com/adr1c-x/downwrite/blob/main/LICENSE',
};
export const openProjectLink = async (page: ProjectLink): Promise<void> => {
  if (desktop) return invoke('open_project_link', { page });
  window.open(projectLinks[page], '_blank', 'noopener');
};

/** The packaged macOS and Windows apps update themselves; Linux packages are updated by the system. */
export const updatesSupported = () => desktop && !import.meta.env.DEV && ['mac', 'windows'].includes(document.documentElement.dataset.platform ?? '');
/** Checks for a new version and asks in a native dialog; "install" means the user chose to install it. */
export const checkForUpdate = (quiet: boolean): Promise<'install' | 'none'> => invoke('check_for_update', { quiet });
/** Installs the update the user accepted and relaunches Downwrite. */
export const installUpdate = (): Promise<void> => invoke('install_update');

export async function loadSession(): Promise<Session | null> {
  const raw = desktop ? await invoke<string | null>('load_session') : localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  const session = JSON.parse(raw) as Session;
  if (!Array.isArray(session.documents) || session.documents.length > 100 || session.documents.some(doc => typeof doc.content !== 'string' || typeof doc.savedContent !== 'string' || typeof doc.id !== 'string')) throw new Error('The recovery session is invalid. Your Markdown files are unaffected.');
  return session;
}

export async function persistSession(session: Session) {
  const raw = JSON.stringify(session);
  localStorage.setItem(SESSION_KEY, raw);
  if (desktop) await invoke('save_session', { content: raw });
}
