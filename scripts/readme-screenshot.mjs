// Captures the README screenshots (docs/screenshot-light.png and docs/screenshot-dark.png)
// from the browser preview, framed as a macOS window. Start `npm run dev` first, then run
// `node scripts/readme-screenshot.mjs`. Playwright uses a fresh profile, so your own drafts
// are never read or changed.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const url = process.env.DOWNWRITE_URL ?? 'http://127.0.0.1:1420';
const out = name => fileURLToPath(new URL(`../docs/${name}`, import.meta.url));
const size = { width: 1240, height: 800 };

const trip = `# A weekend in Lisbon

Three days, carry-on only. Book the **tram 28** early, and leave an afternoon for *getting lost* in [Alfama](https://en.wikipedia.org/wiki/Alfama).

## Before we go

- [x] Book the flat near Graça
- [x] Reserve dinner on Saturday
- [ ] Download offline maps
- [ ] Find the good \`pastel de nata\` place

## Plan

| Day | Morning | Evening | Budget |
| --- | --- | --- | ---: |
| Fri | Arrive, drop bags | Miradouro sunset | €40 |
| Sat | Belém Tower | Fado in Alfama | €85 |
| Sun | LX Factory market | Train to the airport | €30 |
`;

const doc = (name, content) => ({
  id: crypto.randomUUID(), name, path: `/Users/you/Documents/${name}`, content, savedContent: content,
  version: null, mode: 'visual', lineEnding: 'lf', bom: false,
});

const documents = [
  doc('Lisbon trip.md', trip),
  doc('Reading list.md', '# Reading list\n'),
  doc('README.md', '# Project notes\n'),
];

// The real window's traffic lights (trafficLightPosition in tauri.macos.conf.json).
const frame = (image, dark) => `<!doctype html><html><body style="margin:0;background:transparent">
<div style="padding:60px 80px 100px">
  <div style="position:relative;width:${size.width}px;height:${size.height}px;border-radius:12px;overflow:hidden;
    box-shadow:0 0 0 0.5px ${dark ? '#ffffff33' : '#00000040'},0 22px 70px 4px #00000059">
    <img src="data:image/png;base64,${image}" style="display:block;width:100%;height:100%">
    ${['#FF5F57', '#FEBC2E', '#28C840'].map((color, i) => `<span style="position:absolute;top:20px;left:${20 + i * 20}px;width:12px;height:12px;border-radius:50%;background:${color};box-shadow:inset 0 0 0 0.5px #0000001f"></span>`).join('')}
  </div>
</div></body></html>`;

const browser = await chromium.launch();
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: theme });
  const page = await context.newPage();
  const session = { documents, activeId: documents[0].id, theme, tabLayout: 'horizontal' };
  await page.addInitScript(raw => localStorage.setItem('downwrite.session.v1', raw), JSON.stringify(session));
  await page.goto(url);
  await page.getByRole('textbox', { name: 'Visual document' }).waitFor();
  // Lay out the toolbar as the desktop app does, with room for the traffic lights.
  await page.evaluate(() => { document.documentElement.dataset.shell = 'desktop'; });
  await page.addStyleTag({ content: 'body { background: var(--sidebar-bg, var(--paper)); } .main[data-tab-layout] .editor-toolbar { padding-left: 100px; }' });
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.mouse.move(0, size.height - 1);
  await page.waitForTimeout(300);
  const image = (await page.screenshot()).toString('base64');

  const framed = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: size.width + 160, height: size.height + 160 } });
  await framed.setContent(frame(image, theme === 'dark'));
  await framed.locator('body > div').screenshot({ path: out(`screenshot-${theme}.png`), omitBackground: true });
  await context.close();
  await framed.close();
}
await browser.close();
