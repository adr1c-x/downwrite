import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { PanelLeft, PanelTop, ListOrdered, FilePlus2, FolderOpen, FileText, X, Undo2, Redo2, Search, Sun, Moon, Monitor, Save, MoreHorizontal, Check, Circle, Keyboard, Code2, PenLine, Download, RefreshCw, Settings as SettingsIcon, Focus, Maximize } from '@downwrite-icons';
import EditorPane from './EditorPane';
import WindowControls, { customTitleBar } from './WindowControls';
import type { EditorHandle } from './EditorPane';
import { isDirty } from './types';
import type { DocumentState, TabLayout, Theme, EditMode } from './types';
import { Button } from './components/ui/button';
import { ToolButton } from './ToolbarControls';
import { ToolbarMenu, item, optionsInMenuBar, recentMenu, separator } from './menus';
import { desktop, updatesSupported } from './files';
import type { RecentFile } from './files';
import { shortcut, shortcutLabel } from './shortcuts';
import type { MenuEntry } from './menus';
import type { Settings } from './settings';

interface Props {
  documents: DocumentState[]; active: DocumentState; tabLayout: TabLayout; theme: Theme; lineNumbers: boolean; onLineNumbers: () => void; dark: boolean;
  saving: boolean; canUndo: boolean; canRedo: boolean; draftStatus: 'pending' | 'safe' | 'error'; recovered: number;
  editorHandle: RefObject<EditorHandle | null>;
  onActivate: (id: string) => void; onClose: (id: string) => void; onNew: () => void; onOpen: () => void;
  recent: RecentFile[]; onOpenRecent: (path: string) => void; onClearRecent: () => void;
  onSave: () => void; onSaveAs: () => void; onChange: (content: string) => void; onUndo: () => void; onRedo: () => void;
  onMode: (mode: EditMode) => void; onVisualAnyway: () => void; onTabLayout: (layout: TabLayout) => void; onTheme: (theme: Theme) => void;
  onShortcuts: () => void; onCheckUpdates: () => void; onDismissRecovery: () => void;
  onExternal: (choice: 'keep' | 'disk' | 'compare' | 'save' | 'save-as') => void;
  focus: boolean; settings: Settings; onFocus: () => void; onHideInterface: () => void; onSettings: () => void;
}


export default function WorkspaceChrome(props: Props) {
  const { active, tabLayout, documents } = props;
  const tabList = useRef<HTMLDivElement>(null);
  const keyboardNavigation = useRef(false);
  useEffect(() => {
    if (keyboardNavigation.current) {
      tabList.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
      keyboardNavigation.current = false;
    }
  }, [active.id]);

  const tabStrip = <div className={`tab-strip ${tabLayout}`} data-tauri-drag-region>
    {tabLayout === 'vertical' && <div className="tab-list-heading">Documents</div>}
    <div ref={tabList} className="tabs" data-tauri-drag-region role="tablist" aria-label="Documents" aria-orientation={tabLayout === 'vertical' ? 'vertical' : 'horizontal'} onKeyDown={event => {
      const index = documents.findIndex(doc => doc.id === active.id);
      let next = index;
      if (event.key === (tabLayout === 'vertical' ? 'ArrowDown' : 'ArrowRight')) next = (index + 1) % documents.length;
      else if (event.key === (tabLayout === 'vertical' ? 'ArrowUp' : 'ArrowLeft')) next = (index + documents.length - 1) % documents.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = documents.length - 1;
      else return;
      event.preventDefault();
      if (next !== index) { keyboardNavigation.current = true; props.onActivate(documents[next].id); }
    }}>
      {documents.map(doc => <div key={doc.id} className={`document-tab ${doc.id === active.id ? 'active' : ''}`}>
        <Button variant="ghost" className="tab-label" role="tab" tabIndex={doc.id === active.id ? 0 : -1} aria-selected={doc.id === active.id} aria-controls="editor-panel" title={doc.path ?? doc.name} onClick={() => props.onActivate(doc.id)}>
          <FileText size={14} /><span>{doc.name}</span>{doc.external ? <span className="dirty-dot external" aria-label="Changed outside Downwrite" title="Changed outside Downwrite" /> : isDirty(doc) && <span className="dirty-dot" aria-label="Unsaved changes" />}
        </Button>
        <Button variant="ghost" size="icon-sm" className="tab-close" aria-label={`Close ${doc.name}`} title="Close document" onClick={() => props.onClose(doc.id)}><X size={13} /></Button>
      </div>)}
    </div>
    {/* On Windows the tab strip is the title bar: empty space drags the window, and the window buttons sit at its end. */}
    {customTitleBar() && tabLayout === 'horizontal' && <><div className="title-drag" data-tauri-drag-region /><WindowControls /></>}
  </div>;

  const toolbarStart = <div className="toolbar-groups">
    <div className="toolbar-group"><ToolButton className="layout-action" action="toggle-sidebar" label={tabLayout === 'horizontal' ? 'Use sidebar tabs' : 'Use horizontal tabs'} onClick={() => props.onTabLayout(tabLayout === 'horizontal' ? 'vertical' : 'horizontal')}>{tabLayout === 'horizontal' ? <PanelLeft /> : <PanelTop />}</ToolButton></div>
    <div className="toolbar-group file-secondary">
      <ToolButton label="New document" action="new" onClick={props.onNew}><FilePlus2 /></ToolButton>
      <ToolButton label="Open file" action="open" onClick={props.onOpen}><FolderOpen /></ToolButton>
      {/* Windows toolbars conventionally offer New, Open, Save together. */}
      {document.documentElement.dataset.platform === 'windows' && <ToolButton label="Save" action="save" disabled={props.saving} onClick={props.onSave}><Save /></ToolButton>}
    </div>
    <div className="toolbar-group history-actions">
      <ToolButton label="Undo" action="undo" disabled={!props.canUndo} onClick={props.onUndo}><Undo2 /></ToolButton>
      <ToolButton className="redo-action" label="Redo" action="redo" disabled={!props.canRedo} onClick={props.onRedo}><Redo2 /></ToolButton>
    </div>
  </div>;

  const toolbarEnd = (formatting: MenuEntry[]) => <div className="toolbar-view-actions">
    <div className="mode-switch" aria-label="Editing mode">
      <Button variant="ghost" size="default" aria-pressed={active.mode === 'visual'} title={`Visual editor (${shortcutLabel(shortcut('mode:visual')!)})`} className={active.mode === 'visual' ? 'selected' : ''} onClick={() => props.onMode('visual')}><PenLine /><span>Visual</span></Button>
      <Button variant="ghost" size="default" aria-pressed={active.mode === 'source'} title={`Markdown source (${shortcutLabel(shortcut('mode:source')!)})`} className={active.mode === 'source' ? 'selected' : ''} onClick={() => props.onMode('source')}><Code2 /><span>Source</span></Button>
    </div>
    {!optionsInMenuBar() && <ToolbarMenu label="View and document options" icon align="end" trigger={<MoreHorizontal />} entries={[
      { type: 'group', label: 'Document', items: [
        item('New document', props.onNew, { icon: FilePlus2, shortcut: shortcut('new'), overflow: 'file' }),
        item('Open file…', props.onOpen, { icon: FolderOpen, shortcut: shortcut('open'), overflow: 'file' }),
        // Reopening by path needs the desktop backend; browsers can only open through the file picker.
        ...desktop ? [recentMenu(props.recent, props.onOpenRecent, props.onClearRecent, { menu: 'Open recent', clear: 'Clear recent files' })] : [],
        item('Save', props.onSave, { icon: Save, shortcut: shortcut('save'), disabled: props.saving }),
        item('Save as…', props.onSaveAs, { icon: Download, shortcut: shortcut('save-as') }),
        item('Find…', () => props.editorHandle.current?.find(), { icon: Search, shortcut: shortcut('find') }),
        item('Undo', props.onUndo, { icon: Undo2, shortcut: shortcut('undo'), disabled: !props.canUndo, overflow: 'history' }),
        item('Redo', props.onRedo, { icon: Redo2, shortcut: shortcut('redo'), disabled: !props.canRedo, overflow: 'redo' }),
      ] },
      ...formatting,
      separator,
      { type: 'group', label: 'View', items: [
        item('Horizontal tabs', () => props.onTabLayout('horizontal'), { icon: PanelTop, ariaLabel: 'Use horizontal tabs', checked: tabLayout === 'horizontal' }),
        item('Sidebar tabs', () => props.onTabLayout('vertical'), { icon: PanelLeft, ariaLabel: 'Use sidebar tabs', checked: tabLayout === 'vertical', shortcut: shortcut('toggle-sidebar') }),
        item('Line numbers in source', props.onLineNumbers, { icon: ListOrdered, checked: props.lineNumbers }),
        separator,
        item('Focus mode', props.onFocus, { icon: Focus, checked: props.focus, shortcut: shortcut('toggle-focus') }),
        item('Hide interface', props.onHideInterface, { icon: Maximize, shortcut: shortcut('toggle-interface') }),
        separator,
        item('Light theme', () => props.onTheme('light'), { icon: Sun, checked: props.theme === 'light' }),
        item('Dark theme', () => props.onTheme('dark'), { icon: Moon, checked: props.theme === 'dark' }),
        item('System theme', () => props.onTheme('system'), { icon: Monitor, checked: props.theme === 'system' }),
      ] },
      separator,
      item('Settings…', props.onSettings, { icon: SettingsIcon, shortcut: shortcut('settings') }),
      item('Keyboard shortcuts', props.onShortcuts, { icon: Keyboard, shortcut: shortcut('shortcuts') }),
      ...updatesSupported() ? [item('Check for updates…', props.onCheckUpdates, { icon: RefreshCw })] : [],
    ]} />}
    {/* With sidebar tabs there's no tab strip across the top, so the toolbar is the title bar. */}
    {customTitleBar() && tabLayout === 'vertical' && <WindowControls />}
  </div>;

  const external = active.external;
  const diskNotice = external ? <div className="syntax-notice disk-notice" role="alert">
    {external.version === null
      ? <><span><strong>File removed:</strong> {active.name} was deleted or moved outside Downwrite. Your text is still here.</span>
        <Button variant="ghost" onClick={() => props.onExternal('save')}>Save Again</Button><Button variant="ghost" onClick={() => props.onExternal('save-as')}>Save As…</Button></>
      : external.error
      ? <><span><strong>Changed in another app:</strong> the new version of {active.name} can't be opened here. {external.error}</span>
        <Button variant="ghost" onClick={() => props.onExternal('keep')}>Keep My Version</Button><Button variant="ghost" onClick={() => props.onExternal('save-as')}>Save As…</Button></>
      : <><span><strong>Changed in another app:</strong> {active.name} was changed outside Downwrite while you were editing it.</span>
        <Button variant="ghost" onClick={() => props.onExternal('keep')}>Keep My Version</Button><Button variant="ghost" onClick={() => props.onExternal('disk')}>Use Disk Version</Button><Button variant="ghost" onClick={() => props.onExternal('compare')}>Compare</Button></>}
  </div> : null;

  const words = active.content.trim().split(/\s+/).filter(Boolean).length;
  const status = props.draftStatus === 'error' ? 'Recovery failed' : props.draftStatus === 'pending' ? 'Saving recovery…' : isDirty(active) ? 'Unsaved changes' : active.path ? 'Saved' : 'Not saved';

  const statusBar = <footer className="status-bar">
    <div className="save-state" title={props.draftStatus === 'safe' ? `${active.path ?? 'No file selected'} · Recovery draft saved locally` : active.path ?? 'No file selected'}>{props.draftStatus === 'error' ? <Circle size={12} className="error-text" /> : props.draftStatus === 'pending' ? <Circle size={12} /> : <Check size={13} />}<span>{props.saving ? 'Saving…' : status}</span></div>
    <div className="document-stats"><span>{words.toLocaleString()} words</span><span>{active.content.length.toLocaleString()} characters</span><span>{active.lineEnding.toUpperCase()}</span><span>UTF-8</span></div>
  </footer>;

  return <main className="main" data-tab-layout={tabLayout}>
    <EditorPane key={active.id} ref={props.editorHandle} doc={active} dark={props.dark} onChange={props.onChange} undo={props.onUndo} redo={props.onRedo} onMode={() => props.onMode('source')} onVisualAnyway={props.onVisualAnyway} toolbarStart={toolbarStart} toolbarEnd={toolbarEnd} tabStrip={tabStrip} tabLayout={tabLayout} lineNumbers={props.lineNumbers} focus={props.focus} settings={props.settings} statusBar={statusBar} diskNotice={diskNotice} recoveryNotice={props.recovered > 0 ? <div className="recovery-banner"><span>{props.recovered} unsaved {props.recovered === 1 ? 'document' : 'documents'} recovered.</span><Button variant="ghost" size="icon-sm" aria-label="Dismiss recovery notice" onClick={props.onDismissRecovery}><X size={14} /></Button></div> : null} />
  </main>;
}
