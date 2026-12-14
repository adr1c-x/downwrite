import { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { FileText, X, Check, Circle } from '@downwrite-icons';
import WorkspaceChrome from './WorkspaceChrome';
import InterfaceReveal from './InterfaceReveal';
import SettingsDialog from './SettingsDialog';
import { defaultSettings, normalizeSettings } from './settings';
import type { Settings } from './settings';
import type { EditorCommand, EditorHandle } from './EditorPane';
import { DocumentHistory } from './history';
import { listen } from '@tauri-apps/api/event';
import { checkDocuments, checkForUpdate, clearRecent, desktop, watchDocuments, watchedDocuments, failureMessage, installUpdate, loadSession, openFiles, updatesSupported, openRecent, persistSession, recentFiles, reloadFile, saveFile, takeLaunchFiles } from './files';
import type { DiskChange, OpenedFiles, RecentFile } from './files';
import { resolveDiskChange } from './diskChanges';
import { isDirty, makeDocument } from './types';
import type { DiskDocument, DocumentState, EditMode, FileFailure, Session, Theme, TabLayout } from './types';
import { restoreDocuments } from './session';
import { visualEditIssues } from './extensions';
import { useAppMenu } from './appMenu';
import { actionForKey, reference, referenceKeys } from './shortcuts';
import type { AppAction } from './shortcuts';
import { Button } from './components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './components/ui/dialog';

interface DialogState { title: string; message: string; choices: { value: string; label: string; primary?: boolean; danger?: boolean }[]; resolve: (choice: string) => void }

function SaveDialog({ dialog, finish }: { dialog: DialogState; finish: (choice: string) => void }) {
  return <Dialog open onOpenChange={open => { if (!open) finish('cancel'); }}>
    <DialogContent showCloseButton={false}>
      <DialogHeader><FileText className="mb-3 text-muted-foreground" size={28} /><DialogTitle>{dialog.title}</DialogTitle><DialogDescription>{dialog.message}</DialogDescription></DialogHeader>
      <DialogFooter className="flex-wrap">{dialog.choices.map(choice => <Button key={choice.value} variant={choice.primary ? 'default' : choice.danger ? 'destructive' : 'outline'} onClick={() => finish(choice.value)}>{choice.label}</Button>)}</DialogFooter>
    </DialogContent>
  </Dialog>;
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentState[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [theme, setTheme] = useState<Theme>('system');
  const [tabLayout, setTabLayout] = useState<TabLayout>('horizontal');
  const [lineNumbers, setLineNumbers] = useState(false);
  const [systemDark, setSystemDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [draftStatus, setDraftStatus] = useState<'pending' | 'safe' | 'error'>('safe');
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState(false);
  const [recovered, setRecovered] = useState(0);
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focus, setFocus] = useState(false);
  const [interfaceHidden, setInterfaceHidden] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const interfaceRef = useRef(interfaceHidden); interfaceRef.current = interfaceHidden;
  /** Hiding the interface took the window full screen, so showing it again leaves full screen. */
  const enteredFullscreen = useRef(false);
  const documentsRef = useRef(documents);
  const activeRef = useRef(activeId);
  const histories = useRef(new Map<string, DocumentHistory>());
  const editorHandle = useRef<EditorHandle>(null);
  const pendingSaves = useRef(new Set<string>());
  const sessionQueue = useRef(Promise.resolve());
  const approvedClose = useRef(false);
  const closePending = useRef(false);
  const actions = useRef<(action: AppAction) => void>(() => {});
  const currentSession = useRef<Session>({ documents, activeId, theme, tabLayout, lineNumbers, settings });
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  const active = documents.find(doc => doc.id === activeId) ?? documents[0];
  documentsRef.current = documents; activeRef.current = active?.id ?? '';
  currentSession.current = { documents, activeId: active?.id ?? '', theme, tabLayout, lineNumbers, settings };

  const notify = (text: string, error = false) => setToast({ text, error });
  const updateDocuments = (update: (docs: DocumentState[]) => DocumentState[]) => {
    const next = update(documentsRef.current); documentsRef.current = next; setDocuments(next);
    currentSession.current = { ...currentSession.current, documents: next };
  };
  const activate = (id: string) => { histories.current.get(activeRef.current)?.breakGroup(); activeRef.current = id; setActiveId(id); currentSession.current.activeId = id; };
  const history = (doc: DocumentState) => {
    if (!histories.current.has(doc.id)) histories.current.set(doc.id, new DocumentHistory(doc.content));
    return histories.current.get(doc.id)!;
  };

  const ask = (title: string, message: string, choices: DialogState['choices']) => new Promise<string>(resolve => setDialog({ title, message, choices, resolve }));
  const finishDialog = (choice: string) => { dialog?.resolve(choice); setDialog(null); };
  const queueRecovery = (session: Session) => {
    sessionQueue.current = sessionQueue.current.catch(() => {}).then(() => persistSession(session));
    return sessionQueue.current;
  };

  const updateCheck = useRef(false);
  const checkUpdates = async (quiet: boolean) => {
    if (!updatesSupported() || updateCheck.current) return;
    updateCheck.current = true;
    try {
      if (await checkForUpdate(quiet) !== 'install') return;
      notify('Downloading the update…');
      // Unsaved edits come back after the relaunch from the recovery session.
      await queueRecovery(currentSession.current);
      await installUpdate();
    } catch (error) { notify(failureMessage(error), true); }
    finally { updateCheck.current = false; }
  };

  useEffect(() => {
    let live = true;
    loadSession().then(session => {
      if (!live) return;
      const docs = restoreDocuments(session?.documents);
      setDocuments(docs); documentsRef.current = docs;
      setActiveId(session?.activeId && docs.some(doc => doc.id === session.activeId) ? session.activeId : docs[0].id);
      if (session) { setTheme(['system', 'light', 'dark'].includes(session.theme) ? session.theme : 'system'); setTabLayout(session.tabLayout === 'vertical' ? 'vertical' : 'horizontal'); setLineNumbers(session.lineNumbers === true); setSettings(normalizeSettings(session.settings)); setRecovered(docs.filter(isDirty).length); }
      docs.forEach(doc => histories.current.set(doc.id, new DocumentHistory(doc.content)));
      setLoaded(true);
    }).catch(error => {
      if (!live) return;
      const doc = makeDocument();
      setDocuments([doc]); documentsRef.current = [doc]; setActiveId(doc.id); setLoaded(true); notify(failureMessage(error), true);
    });
    const media = matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setSystemDark(media.matches);
    media.addEventListener('change', listener);
    return () => { live = false; media.removeEventListener('change', listener); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);

  useEffect(() => {
    // macOS hides the traffic lights in full screen, so the toolbar drops their inset.
    if (!desktop) return;
    const window = getCurrentWindow();
    let was = false;
    const sync = () => window.isFullscreen().then(full => {
      document.documentElement.toggleAttribute('data-fullscreen', full);
      setFullscreen(full);
      // Leaving full screen another way (the green button, the system) brings the interface back with it.
      if (was && !full && interfaceRef.current && enteredFullscreen.current) { enteredFullscreen.current = false; setInterfaceHidden(false); }
      was = full;
    }).catch(() => {});
    sync();
    const unlisten = window.onResized(sync);
    return () => { void unlisten.then(stop => stop()); };
  }, []);

  useEffect(() => {
    if (desktop && loaded) getCurrentWindow().setTheme(theme === 'system' ? null : theme).catch(error => notify(failureMessage(error), true));
  }, [theme, loaded]);

  useEffect(() => {
    if (!loaded) return;
    setDraftStatus('pending');
    const timeout = setTimeout(() => {
      queueRecovery(currentSession.current).then(() => setDraftStatus('safe')).catch(error => { setDraftStatus('error'); notify(`Recovery draft could not be stored: ${failureMessage(error)}`, true); });
    }, 300);
    return () => clearTimeout(timeout);
  }, [documents, activeId, theme, tabLayout, lineNumbers, settings, loaded]);

  useEffect(() => {
    if (interfaceHidden) document.documentElement.dataset.interface = 'hidden';
    else delete document.documentElement.dataset.interface;
  }, [interfaceHidden]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), toast.error ? 9000 : 3500);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (!active) return;
    const title = `${isDirty(active) ? '● ' : ''}${active.name} — Downwrite`;
    document.title = title;
    if (desktop) getCurrentWindow().setTitle(title).catch(() => {});
  }, [active?.name, active?.content, active?.savedContent]);

  const changeContent = (content: string) => {
    const doc = documentsRef.current.find(d => d.id === activeRef.current);
    if (!doc || content === doc.content) return;
    history(doc).record(content);
    updateDocuments(docs => docs.map(d => d.id === doc.id ? { ...d, content } : d));
  };

  const undo = () => {
    const doc = documentsRef.current.find(d => d.id === activeRef.current);
    if (!doc || !history(doc).canUndo) return;
    const content = history(doc).undo(); updateDocuments(docs => docs.map(d => d.id === doc.id ? { ...d, content } : d));
  };
  const redo = () => {
    const doc = documentsRef.current.find(d => d.id === activeRef.current);
    if (!doc || !history(doc).canRedo) return;
    const content = history(doc).redo(); updateDocuments(docs => docs.map(d => d.id === doc.id ? { ...d, content } : d));
  };

  const newDocument = () => {
    let n = 1;
    while (documentsRef.current.some(doc => doc.name === `Untitled${n === 1 ? '' : ` ${n}`}.md`)) n++;
    const doc = makeDocument({ name: `Untitled${n === 1 ? '' : ` ${n}`}.md` });
    histories.current.set(doc.id, new DocumentHistory(''));
    updateDocuments(docs => [...docs, doc]); activate(doc.id);
    setTimeout(() => editorHandle.current?.focus(), 100);
  };

  /** Adds opened files as tabs, or switches to a tab that already has the file. */
  const addFiles = (files: DiskDocument[]) => {
    let last = '';
    updateDocuments(docs => {
      const next = [...docs];
      files.forEach(file => {
        const existing = file.path && next.find(doc => doc.path === file.path);
        if (existing) { last = existing.id; return; }
        const doc = makeDocument(file);
        histories.current.set(doc.id, new DocumentHistory(doc.content)); next.push(doc); last = doc.id;
      });
      return next;
    });
    if (last) activate(last);
  };

  const open = async () => {
    try { addFiles(await openFiles()); } catch (error) { notify(failureMessage(error), true); }
  };

  const openRecentFile = async (path: string) => {
    try { addFiles([await openRecent(path)]); } catch (error) { notify(failureMessage(error), true); }
  };
  const clearRecentFiles = () => { clearRecent().catch(error => notify(failureMessage(error), true)); };

  const openedFromSystem = ({ documents: files, errors }: OpenedFiles) => {
    addFiles(files);
    if (errors.length) notify(`Could not open ${errors.join('; ')}`, true);
  };
  const openedFromSystemRef = useRef(openedFromSystem); openedFromSystemRef.current = openedFromSystem;
  const checkUpdatesRef = useRef(checkUpdates); checkUpdatesRef.current = checkUpdates;

  useEffect(() => {
    if (!desktop) return;
    recentFiles().then(setRecent).catch(() => {});
    const stops = [listen<RecentFile[]>('recent-changed', event => setRecent(event.payload))];
    return () => { stops.forEach(stop => void stop.then(unlisten => unlisten())); };
  }, []);

  useEffect(() => {
    // Files from Explorer or the jump list open once the restored session is in place.
    if (!desktop || !loaded) return;
    takeLaunchFiles().then(opened => openedFromSystemRef.current(opened)).catch(error => notify(failureMessage(error), true));
    // Look for a new version once per launch, after the session is back; it only speaks up if there is one.
    if (settingsRef.current.checkUpdatesOnLaunch) void checkUpdatesRef.current(true);
    const stop = listen<OpenedFiles>('open-files', event => openedFromSystemRef.current(event.payload));
    return () => { void stop.then(unlisten => unlisten()); };
  }, [loaded]);

  // Other apps' changes to open files: the backend's watcher reports them as they happen,
  // and a check when the window comes forward (and after a restored session) catches what
  // a watcher can miss, such as network folders or edits made while Downwrite was closed.
  const watched = desktop ? JSON.stringify(watchedDocuments(documents)) : '';
  useEffect(() => {
    if (!desktop || !loaded) return;
    watchDocuments(JSON.parse(watched)).catch(error => console.error('File watcher', error));
  }, [watched, loaded]);
  useEffect(() => {
    if (!desktop || !loaded) return;
    const check = () => { checkDocuments(watchedDocuments(documentsRef.current)).then(changes => applyDiskChangesRef.current(changes)).catch(() => {}); };
    check();
    const stops = [
      listen<DiskChange>('document-changed', event => applyDiskChangesRef.current([event.payload])),
      getCurrentWindow().onFocusChanged(({ payload: focused }) => { if (focused) check(); }),
    ];
    return () => { stops.forEach(stop => void stop.then(unlisten => unlisten())); };
  }, [loaded]);

  const save = async (id = activeRef.current, saveAs = false, force = false): Promise<boolean> => {
    const doc = documentsRef.current.find(d => d.id === id);
    if (!doc || pendingSaves.current.has(id)) return false;
    pendingSaves.current.add(id); setSaving(true); history(doc).breakGroup();
    let conflict = false;
    try {
      const result = await saveFile(doc, saveAs, force);
      if (!result) return false;
      updateDocuments(docs => docs.map(d => d.id === id ? { ...d, name: result.name, path: result.path, version: result.version, savedContent: doc.content, external: undefined } : d));
      notify(desktop || result.path ? `Saved ${result.name}` : `Saved a copy of ${result.name}`);
      await queueRecovery(currentSession.current);
      return true;
    } catch (error) {
      if ((error as FileFailure)?.kind === 'conflict') conflict = true;
      else notify(failureMessage(error), true);
    } finally { pendingSaves.current.delete(id); setSaving(pendingSaves.current.size > 0); }
    if (conflict) {
      const choice = await ask('File changed on disk', `${doc.name} was changed or removed outside Downwrite. Your edits are safe here. Choose how to continue.`, [
        { value: 'cancel', label: 'Cancel' }, { value: 'reload', label: 'Review disk version' }, { value: 'copy', label: 'Save a copy', primary: true }, { value: 'overwrite', label: 'Replace disk file', danger: true },
      ]);
      if (choice === 'copy') return save(id, true);
      if (choice === 'overwrite') return save(id, false, true);
      if (choice === 'reload') await openDiskCopy(doc);
    }
    return false;
  };

  /** Opens what is on disk in a separate, unsaved tab, next to the edits. */
  const openDiskCopy = async (doc: DocumentState) => {
    if (!doc.path) return;
    try {
      const disk = await reloadFile(doc.path);
      const copy = makeDocument({ ...disk, name: `${disk.name} (disk version)`, path: null });
      updateDocuments(docs => [...docs, copy]); activate(copy.id);
      notify('Opened the disk version in a separate tab. Your edits are still in the original tab.');
    } catch (error) { notify(failureMessage(error), true); }
  };

  /** Takes a change another app made: tabs without edits follow the file, tabs with edits show the banner. */
  const applyDiskChanges = (changes: DiskChange[]) => {
    for (const change of changes) {
      for (const doc of documentsRef.current.filter(d => d.path === change.path && !pendingSaves.current.has(d.id))) {
        const { doc: next, outcome } = resolveDiskChange(doc, change);
        if (next === doc) continue;
        if (outcome === 'reloaded') {
          // One undo step, so ⌘Z brings back the text from before the reload.
          const steps = history(doc); steps.breakGroup(); steps.record(next.content); steps.breakGroup();
        }
        updateDocuments(docs => docs.map(d => d.id === doc.id ? next : d));
        if (outcome === 'reloaded' && doc.id === activeRef.current) notify(`Reloaded ${doc.name}: it changed in another app`);
        if (outcome === 'flagged' && doc.id !== activeRef.current) notify(`${doc.name} ${change.version ? 'changed' : 'was removed'} outside Downwrite`);
      }
    }
  };
  const applyDiskChangesRef = useRef(applyDiskChanges); applyDiskChangesRef.current = applyDiskChanges;

  /** The banner's choices for a tab whose file another app changed or removed. */
  const resolveExternal = async (id: string, choice: 'keep' | 'disk' | 'compare' | 'save' | 'save-as') => {
    const doc = documentsRef.current.find(d => d.id === id);
    if (!doc?.external) return;
    const external = doc.external;
    if (choice === 'compare') return openDiskCopy(doc);
    if (choice === 'save-as') return void await save(id, true);
    // Saving over a removed file expects nothing on disk; the banner stays until the save works.
    if (choice === 'save') { updateDocuments(docs => docs.map(d => d.id === id ? { ...d, version: null } : d)); return void await save(id); }
    // Keeping these edits accepts the new disk version as the one the next save replaces.
    if (choice === 'keep') return updateDocuments(docs => docs.map(d => d.id === id ? { ...d, version: external.version, external: undefined } : d));
    if (!doc.path) return;
    try {
      const disk = await reloadFile(doc.path);
      const steps = history(doc); steps.breakGroup(); steps.record(disk.content); steps.breakGroup();
      updateDocuments(docs => docs.map(d => d.id === id ? { ...d, content: disk.content, savedContent: disk.content, version: disk.version, lineEnding: disk.lineEnding, bom: disk.bom, external: undefined } : d));
      notify(`Loaded the disk version of ${doc.name}. Undo brings back your edits.`);
    } catch (error) { notify(failureMessage(error), true); }
  };

  const approveDocumentClose = async (doc: DocumentState) => {
    if (!isDirty(doc)) return 'keep';
    activate(doc.id);
    const choice = await ask('Save changes?', `${doc.name} has edits that have not been saved to a file.`, [
      { value: 'cancel', label: 'Cancel' }, { value: 'discard', label: 'Discard changes', danger: true }, { value: 'save', label: 'Save changes', primary: true },
    ]);
    if (choice === 'save') return await save(doc.id) && !isDirty(documentsRef.current.find(d => d.id === doc.id)!) ? 'keep' : 'cancel';
    return choice;
  };

  const closeDocument = async (id = activeRef.current) => {
    if (closePending.current || pendingSaves.current.has(id)) return;
    closePending.current = true;
    try {
      const doc = documentsRef.current.find(d => d.id === id); if (!doc) return;
      if (await approveDocumentClose(doc) === 'cancel') return;
      const index = documentsRef.current.findIndex(d => d.id === id);
      updateDocuments(docs => docs.filter(d => d.id !== id)); histories.current.delete(id);
      if (!documentsRef.current.length) newDocument();
      else if (activeRef.current === id) activate(documentsRef.current[Math.min(index, documentsRef.current.length - 1)].id);
    } finally { closePending.current = false; }
  };

  const switchMode = (mode?: 'visual' | 'source') => {
    const doc = documentsRef.current.find(d => d.id === activeRef.current); if (!doc) return;
    history(doc).breakGroup();
    updateDocuments(docs => docs.map(d => d.id === doc.id ? { ...d, mode: mode ?? (d.mode === 'visual' ? 'source' : 'visual') } : d));
  };

  /** The banner already says what would be lost, so the person's choice needs no second warning. */
  const editVisualAnyway = () => {
    const id = activeRef.current;
    updateDocuments(docs => docs.map(d => d.id === id ? { ...d, visualAnyway: true } : d));
  };

  const showInterface = async (show: boolean) => {
    if (show === !interfaceRef.current) return;
    setInterfaceHidden(!show); interfaceRef.current = !show;
    if (!show) notify('Press Esc to show the interface');
    if (!desktop) return;
    const window = getCurrentWindow();
    try {
      if (!show && settingsRef.current.hideFullScreen && !await window.isFullscreen()) { enteredFullscreen.current = true; await window.setFullscreen(true); }
      if (show && enteredFullscreen.current) { enteredFullscreen.current = false; await window.setFullscreen(false); }
    } catch (error) { notify(failureMessage(error), true); }
  };

  actions.current = action => {
    // Quit still works over Settings and the shortcut reference, as ⌘Q does in Mac apps;
    // a pending confirmation (dialog) blocks everything.
    if (dialog || ((help || settingsOpen) && action !== 'quit')) return;
    if (action === 'new') newDocument();
    if (action === 'open') void open();
    if (action === 'save') void save();
    if (action === 'save-as') void save(activeRef.current, true);
    if (action === 'close') void closeDocument();
    if (action === 'undo') undo();
    if (action === 'redo') redo();
    if (action === 'quit' && desktop) void getCurrentWindow().close();
    if (action === 'find') editorHandle.current?.find();
    if (action === 'find-next' || action === 'find-previous') editorHandle.current?.findNext(action === 'find-next' ? 1 : -1);
    if (action === 'shortcuts') setHelp(true);
    if (action === 'check-updates') void checkUpdates(false);
    if (action === 'settings') setSettingsOpen(true);
    if (action === 'toggle-focus') setFocus(on => !on);
    if (action === 'toggle-interface') void showInterface(interfaceRef.current);
    if (action === 'mode:visual' || action === 'mode:source') switchMode(action.slice(5) as EditMode);
    if (action === 'next-document' || action === 'previous-document') {
      const docs = documentsRef.current, index = docs.findIndex(doc => doc.id === activeRef.current);
      const next = docs[(index + (action === 'next-document' ? 1 : -1) + docs.length) % docs.length];
      if (next && docs.length > 1) activate(next.id);
    }
    if (action === 'toggle-line-numbers') setLineNumbers(shown => !shown);
    if (action === 'toggle-sidebar') setTabLayout(layout => layout === 'vertical' ? 'horizontal' : 'vertical');
    if (action.startsWith('theme:')) setTheme(action.slice(6) as Theme);
    if (action.startsWith('format:')) editorHandle.current?.command(action.slice(7) as EditorCommand);
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (dialog || document.querySelector('[role="dialog"]')) return;
      const action = actionForKey(event);
      if (!action) return;
      // Handled here so the editors' own keymaps and the menu bar don't act twice.
      event.preventDefault();
      event.stopPropagation();
      actions.current(action);
    };
    // Esc shows the interface again, unless something on the page used it first
    // (a search bar, CodeMirror) or a dialog or menu is open. ProseMirror marks every
    // Esc as handled, so the visual editor's slash menu stops its own from bubbling instead.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !interfaceRef.current) return;
      if (event.defaultPrevented && !(event.target instanceof Element && event.target.closest('.ProseMirror'))) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      void showInterfaceRef.current(true);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!desktop && documentsRef.current.some(isDirty)) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('keydown', handleKey, true); window.addEventListener('keydown', escape); window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('keydown', handleKey, true); window.removeEventListener('keydown', escape); window.removeEventListener('beforeunload', beforeUnload); };
  }, [dialog]);

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    const cleanups: (() => void)[] = [];
    const add = (cleanup: () => void) => { if (disposed) cleanup(); else cleanups.push(cleanup); };
    void getCurrentWindow().onCloseRequested(async event => {
      if (approvedClose.current) return;
      event.preventDefault();
      if (closePending.current || pendingSaves.current.size) return;
      closePending.current = true;
      try {
        const discarded = new Set<string>();
        for (const doc of [...documentsRef.current]) {
          const choice = await approveDocumentClose(doc);
          if (choice === 'cancel') return;
          if (choice === 'discard') discarded.add(doc.id);
        }
        updateDocuments(docs => docs.map(doc => discarded.has(doc.id) ? { ...doc, content: doc.savedContent } : doc));
        await queueRecovery(currentSession.current);
        approvedClose.current = true;
        await getCurrentWindow().destroy();
      } catch (error) { notify(failureMessage(error), true); }
      finally { closePending.current = false; }
    }).then(add);
    return () => { disposed = true; cleanups.forEach(cleanup => cleanup()); };
  }, []);

  const showInterfaceRef = useRef(showInterface); showInterfaceRef.current = showInterface;
  const menuHistory = active ? history(active) : null;
  useAppMenu({
    canUndo: !!menuHistory?.canUndo, canRedo: !!menuHistory?.canRedo, saving,
    canFormat: !!active && active.mode === 'visual' && (!!active.visualAnyway || !visualEditIssues(active.content).length),
    mode: active?.mode ?? 'visual', tabLayout, theme, lineNumbers, focus, interfaceHidden, recent,
  }, action => actions.current(action), { open: path => { void openRecentFile(path); }, clear: clearRecentFiles });

  if (!loaded || !active) return <div className="startup"><p>Loading…</p></div>;

  const activeHistory = history(active);

  return <div className="app-shell">
    <WorkspaceChrome documents={documents} active={active} tabLayout={tabLayout} theme={theme} lineNumbers={lineNumbers} onLineNumbers={() => setLineNumbers(shown => !shown)} dark={dark} saving={saving} canUndo={activeHistory.canUndo} canRedo={activeHistory.canRedo} draftStatus={draftStatus} recovered={recovered} editorHandle={editorHandle} onActivate={activate} onClose={id => { void closeDocument(id); }} onNew={newDocument} onOpen={() => { void open(); }} recent={recent} onOpenRecent={path => { void openRecentFile(path); }} onClearRecent={clearRecentFiles} onSave={() => { void save(); }} onSaveAs={() => { void save(active.id, true); }} onChange={changeContent} onUndo={undo} onRedo={redo} onMode={switchMode} onVisualAnyway={editVisualAnyway} onTabLayout={setTabLayout} onTheme={setTheme} onShortcuts={() => setHelp(true)} onCheckUpdates={() => { void checkUpdates(false); }} onDismissRecovery={() => setRecovered(0)} onExternal={(choice: 'keep' | 'disk' | 'compare' | 'save' | 'save-as') => { void resolveExternal(active.id, choice); }} focus={focus} settings={settings} onFocus={() => setFocus(on => !on)} onHideInterface={() => { void showInterface(false); }} onSettings={() => setSettingsOpen(true)} />
    {interfaceHidden && <InterfaceReveal fullscreen={fullscreen} onShow={() => { void showInterface(true); }} />}
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role="status">{toast.error ? <Circle size={15} /> : <Check size={15} />}<span>{toast.text}</span><button aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={14} /></button></div>}
    {dialog && <SaveDialog dialog={dialog} finish={finishDialog} />}
    <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onSettings={change => setSettings(current => ({ ...current, ...change }))} theme={theme} onTheme={setTheme} tabLayout={tabLayout} onTabLayout={setTabLayout} lineNumbers={lineNumbers} onLineNumbers={setLineNumbers} onCheckUpdates={() => { void checkUpdates(false); }} notify={notify} />
    <Dialog open={help} onOpenChange={setHelp}>
      <DialogContent>
        <DialogHeader><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>Use these shortcuts while editing in Downwrite.</DialogDescription></DialogHeader>
        <div className="shortcut-list">{reference.map(group => <section key={group.title}>
          <h3>{group.title}</h3>
          {group.items.map(([label, entry]) => <div key={label}><span>{label}</span><kbd>{referenceKeys(entry)}</kbd></div>)}
        </section>)}</div>
      </DialogContent>
    </Dialog>
  </div>;
}
