import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { desktop } from './files';

/** Windows draws the app's own title bar, so it also draws the window buttons
    (tauri.windows.conf.json turns off decorations). The glyphs are the ones
    Windows' caption buttons use, from Segoe Fluent Icons (Windows 11) or Segoe
    MDL2 Assets (Windows 10). */
export const customTitleBar = () => desktop && document.documentElement.dataset.platform === 'windows';

const glyphs = { minimize: '', maximize: '', restore: '', close: '' };

export default function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const window = getCurrentWindow();
    const sync = () => { window.isMaximized().then(setMaximized).catch(() => {}); };
    sync();
    const resized = window.onResized(sync);
    // Caption buttons dim while the window is inactive, as Windows' own do.
    const focus = window.onFocusChanged(({ payload }) => document.documentElement.toggleAttribute('data-window-inactive', !payload));
    return () => { void resized.then(stop => stop()); void focus.then(stop => stop()); };
  }, []);
  const window = getCurrentWindow();
  return <div className="window-controls">
    <button type="button" className="caption-button" aria-label="Minimize" title="Minimize" tabIndex={-1} onClick={() => { void window.minimize(); }}>{glyphs.minimize}</button>
    <button type="button" className="caption-button" aria-label={maximized ? 'Restore' : 'Maximize'} title={maximized ? 'Restore down' : 'Maximize'} tabIndex={-1} onClick={() => { void window.toggleMaximize(); }}>{maximized ? glyphs.restore : glyphs.maximize}</button>
    <button type="button" className="caption-button close" aria-label="Close" title="Close" tabIndex={-1} onClick={() => { void window.close(); }}>{glyphs.close}</button>
  </div>;
}
