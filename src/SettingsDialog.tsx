import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Tabs } from '@base-ui/react/tabs';
import { Settings as SettingsIcon, Focus, Info, ExternalLink } from '@downwrite-icons';
import { Dialog, DialogContent, DialogTitle } from './components/ui/dialog';
import { Button } from './components/ui/button';
import { Switch } from './components/ui/switch';
import { desktop, failureMessage, makeDefaultMarkdownApp, openProjectLink, updatesSupported } from './files';
import type { ProjectLink } from './files';
import { MAX_FOCUS_LINES } from './settings';
import type { Settings } from './settings';
import { shortcut, shortcutLabel } from './shortcuts';
import type { AppAction } from './shortcuts';
import type { TabLayout, Theme } from './types';

type Page = 'general' | 'focus' | 'about';

interface Props {
  open: boolean; onOpenChange: (open: boolean) => void;
  settings: Settings; onSettings: (change: Partial<Settings>) => void;
  theme: Theme; onTheme: (theme: Theme) => void;
  tabLayout: TabLayout; onTabLayout: (layout: TabLayout) => void;
  lineNumbers: boolean; onLineNumbers: (shown: boolean) => void;
  onCheckUpdates: () => void;
  notify: (text: string, error?: boolean) => void;
}

const pages: { id: Page; label: string; icon: typeof SettingsIcon }[] = [
  { id: 'general', label: 'General', icon: SettingsIcon },
  { id: 'focus', label: 'Focus', icon: Focus },
  { id: 'about', label: 'About', icon: Info },
];

/** A setting: its name and explanation on the left, its control on the right. */
function Row({ id, label, description, children }: { id?: string; label: string; description?: ReactNode; children?: ReactNode }) {
  return <div className="settings-row">
    <div className="settings-label">{id ? <label htmlFor={id}>{label}</label> : <span>{label}</span>}{description && <p>{description}</p>}</div>
    {children && <div className="settings-control">{children}</div>}
  </div>;
}

function Section({ title, action, description, children }: { title: string; action?: AppAction; description?: string; children: ReactNode }) {
  const keys = action && shortcut(action);
  return <section className="settings-section">
    <h3>{title}{keys && <kbd>{shortcutLabel(keys)}</kbd>}</h3>
    {description && <p className="settings-section-description">{description}</p>}
    <div className="settings-group">{children}</div>
  </section>;
}

/** A segmented control for two or three choices, as a radio group. */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  const move = (event: KeyboardEvent) => {
    const step = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex(([option]) => option === value);
    const next = options[(index + step + options.length) % options.length][0];
    onChange(next);
    (event.currentTarget.querySelector(`[data-value="${next}"]`) as HTMLElement | null)?.focus();
  };
  return <div className="settings-segmented" role="radiogroup" aria-label={label} onKeyDown={move}>
    {options.map(([option, text]) => <button key={option} type="button" role="radio" data-value={option} aria-checked={value === option} tabIndex={value === option ? 0 : -1} onClick={() => onChange(option)}>{text}</button>)}
  </div>;
}

function LineCount({ id, value, onChange }: { id: string; value: number | null; onChange: (value: number | null) => void }) {
  return <select id={id} className="settings-select" value={value ?? 'all'} onChange={event => onChange(event.target.value === 'all' ? null : Number(event.target.value))}>
    {Array.from({ length: MAX_FOCUS_LINES }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count === 1 ? '1 line' : `${count} lines`}</option>)}
    <option value="all">All</option>
  </select>;
}

function DefaultApp({ notify }: { notify: Props['notify'] }) {
  const platform = document.documentElement.dataset.platform;
  if (!desktop) return null;
  const run = () => makeDefaultMarkdownApp().then(result => {
    if (result === 'already') notify('Downwrite is already the default app for Markdown files');
    if (result === 'changed') notify('Markdown files now open in Downwrite');
  }).catch(error => notify(failureMessage(error), true));
  if (platform === 'mac') return <Row label="Default app for Markdown files" description="Open .md files in Downwrite when you double-click them in Finder. macOS asks you to confirm.">
    <Button variant="outline" size="sm" onClick={() => { void run(); }}>Make Default</Button>
  </Row>;
  if (platform === 'windows') return <Row label="Default app for Markdown files" description="Windows sets this in Settings › Apps › Default apps. Search for .md and choose Downwrite.">
    <Button variant="outline" size="sm" onClick={() => { void run(); }}>Open Default Apps</Button>
  </Row>;
  return <Row label="Default app for Markdown files" description="Choose Downwrite for Markdown files in your file manager's Open With dialog." />;
}

const links: [ProjectLink, string][] = [['website', 'Website'], ['releases', 'Release notes'], ['source', 'Source code']];

export default function SettingsDialog(props: Props) {
  const [page, setPage] = useState<Page>('general');
  const { settings, onSettings, notify } = props;
  const open = (link: ProjectLink) => { openProjectLink(link).catch(error => notify(failureMessage(error), true)); };

  return <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent className="settings-dialog h-[min(540px,calc(100dvh-2rem))] gap-0 overflow-hidden p-0 sm:max-w-[760px]">
      <Tabs.Root className="settings-layout" value={page} onValueChange={value => setPage(value as Page)} orientation="vertical">
        <nav className="settings-nav">
          <DialogTitle className="settings-title">Settings</DialogTitle>
          <Tabs.List className="settings-tabs" aria-label="Settings sections">
            {pages.map(({ id, label, icon: Icon }) => <Tabs.Tab key={id} value={id} className="settings-tab"><Icon size={16} />{label}</Tabs.Tab>)}
          </Tabs.List>
        </nav>

        <Tabs.Panel value="general" className="settings-panel">
          <h2>General</h2>
          <Section title="Appearance">
            <Row label="Theme"><Segmented label="Theme" value={props.theme} onChange={props.onTheme} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} /></Row>
            <Row label="Document tabs" description="A row across the top suits a few documents; the sidebar lists more."><Segmented label="Document tabs" value={props.tabLayout} onChange={props.onTabLayout} options={[['horizontal', 'Top'], ['vertical', 'Sidebar']]} /></Row>
            <Row id="settings-line-numbers" label="Line numbers in Source"><Switch id="settings-line-numbers" checked={props.lineNumbers} onCheckedChange={props.onLineNumbers} /></Row>
          </Section>
          {desktop && <Section title="Files"><DefaultApp notify={notify} /></Section>}
        </Tabs.Panel>

        <Tabs.Panel value="focus" className="settings-panel">
          <h2>Focus</h2>
          <Section title="Focus Mode" action="toggle-focus" description="Fades the text around the line you're writing. Click any line to move there; selected text always shows in full.">
            <Row id="settings-typewriter" label="Keep the current line in the middle" description="Scrolls as you type, like a typewriter, so your eyes stay in one place."><Switch id="settings-typewriter" checked={settings.typewriter} onCheckedChange={typewriter => onSettings({ typewriter })} /></Row>
            <Row id="settings-lines-above" label="Lines shown above"><LineCount id="settings-lines-above" value={settings.linesAbove} onChange={linesAbove => onSettings({ linesAbove })} /></Row>
            <Row id="settings-lines-below" label="Lines shown below"><LineCount id="settings-lines-below" value={settings.linesBelow} onChange={linesBelow => onSettings({ linesBelow })} /></Row>
          </Section>
          <Section title="Hide Interface" action="toggle-interface" description="Hides the toolbar, tabs and status bar so only the page is left. Press Esc to bring them back.">
            {desktop
              ? <Row id="settings-full-screen" label="Enter full screen" description="Turn off to hide the interface without changing the window's size."><Switch id="settings-full-screen" checked={settings.hideFullScreen} onCheckedChange={hideFullScreen => onSettings({ hideFullScreen })} /></Row>
              : <Row label="Enter full screen" description="Available in the desktop app." />}
          </Section>
        </Tabs.Panel>

        <Tabs.Panel value="about" className="settings-panel">
          <div className="settings-about">
            <img src={`${import.meta.env.BASE_URL}downwrite.png`} width={72} height={72} alt="" />
            <h2>Downwrite</h2>
            <p>Version {__DOWNWRITE_VERSION__}</p>
            {updatesSupported() && <Button variant="outline" size="sm" onClick={props.onCheckUpdates}>Check for Updates…</Button>}
          </div>
          {updatesSupported() && <Section title="Updates">
            <Row id="settings-auto-update" label="Check for updates automatically" description="Looks for a new version each time Downwrite starts, and asks before installing it."><Switch id="settings-auto-update" checked={settings.checkUpdatesOnLaunch} onCheckedChange={checkUpdatesOnLaunch => onSettings({ checkUpdatesOnLaunch })} /></Row>
          </Section>}
          <div className="settings-links">
            {links.map(([link, label]) => <Button key={link} variant="ghost" size="sm" onClick={() => open(link)}>{label}<ExternalLink size={13} /></Button>)}
          </div>
          <p className="settings-legal">Released under the <button type="button" onClick={() => open('license')}>MIT License</button>. No account, no cloud, no analytics.</p>
        </Tabs.Panel>
      </Tabs.Root>
    </DialogContent>
  </Dialog>;
}
