import { useEffect, useRef, useState } from 'react';
import { Button } from './components/ui/button';
import WindowControls, { customTitleBar } from './WindowControls';
import { shortcut, shortcutLabel } from './shortcuts';

/** While the interface is hidden, moving the pointer brings up a button to show it
    again; typing or two seconds of stillness put it away. On Windows outside full
    screen the strip is also the title bar, since the window has no frame of its own. */
export default function InterfaceReveal({ fullscreen, onShow }: { fullscreen: boolean; onShow: () => void }) {
  const [visible, setVisible] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const hide = () => { clearTimeout(timer); setVisible(false); };
    const move = (event: PointerEvent) => {
      // Ignore the tiny movements a resting hand or trackpad makes.
      const from = last.current; last.current = { x: event.clientX, y: event.clientY };
      if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < 4) return;
      setVisible(true); clearTimeout(timer);
      timer = window.setTimeout(() => { if (!document.querySelector('.interface-reveal:hover')) setVisible(false); }, 2000);
    };
    window.addEventListener('pointermove', move); window.addEventListener('keydown', hide);
    return () => { clearTimeout(timer); window.removeEventListener('pointermove', move); window.removeEventListener('keydown', hide); };
  }, []);
  const titleBar = customTitleBar() && !fullscreen;
  return <div className={`interface-reveal ${visible ? 'visible' : ''}`} data-tauri-drag-region={titleBar || undefined}>
    <Button variant="secondary" size="sm" onClick={onShow}>Show Interface<kbd>{shortcutLabel(shortcut('toggle-interface')!)} or Esc</kbd></Button>
    {titleBar && <WindowControls />}
  </div>;
}
