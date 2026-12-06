import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

const lines = Array.from({ length: 40 }, (_, i) => `Line ${i + 1}: the quick brown fox jumps over the lazy dog while the writer keeps typing.`);
const sample = `# Draft\n\n${lines.join('\n\n')}\n`;
const SESSION = 'downwrite.session.v1';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(([key, content]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      documents: [{ id: 'draft', name: 'Draft.md', path: null, content, savedContent: content, version: null, lineEnding: 'lf', bom: false, mode: 'visual' }],
      activeId: 'draft', theme: 'light', tabLayout: 'horizontal',
    }));
  }, [SESSION, sample]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Draft' })).toBeVisible();
});

/** How far the caret's middle is from the middle of the editor's scroller, in pixels. */
async function caretOffset(page: Page, scroller: string) {
  return page.evaluate(selector => {
    const box = document.querySelector(selector)!.getBoundingClientRect();
    const cursor = document.querySelector('.cm-cursor-primary');
    const caret = cursor ? cursor.getBoundingClientRect() : getSelection()!.getRangeAt(0).getBoundingClientRect();
    return Math.abs((caret.top + caret.bottom) / 2 - (box.top + box.height / 2));
  }, scroller);
}

test('hiding the interface leaves only the page, and Esc brings it back', async ({ page }) => {
  await page.locator('.downwrite-document p').nth(3).click();
  await page.keyboard.press('ControlOrMeta+Shift+H');
  await expect(page.getByRole('toolbar', { name: 'Editor toolbar' })).toBeHidden();
  await expect(page.getByRole('tablist', { name: 'Documents' })).toBeHidden();
  await expect(page.locator('.status-bar')).toBeHidden();
  // Esc that closes the slash menu doesn't also bring the interface back.
  await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Insert a block' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox', { name: 'Insert a block' })).toBeHidden();
  await expect(page.getByRole('toolbar', { name: 'Editor toolbar' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('toolbar', { name: 'Editor toolbar' })).toBeVisible();
  await expect(page.locator('.status-bar')).toBeVisible();
});

test('focus mode keeps the current line in the middle of the visual editor', async ({ page }) => {
  await page.locator('.downwrite-document p').nth(2).click();
  await page.keyboard.press('ControlOrMeta+Shift+F');
  const area = page.locator('.editing-area');
  await expect(area).toHaveAttribute('data-focus', 'true');
  await expect(area).toHaveAttribute('data-typewriter', 'true');
  await expect.poll(() => caretOffset(page, '.document-scroll')).toBeLessThan(4);
  // Not End: on macOS it scrolls the view to the bottom, as Home and End do in Mac apps.
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Enter'); await page.keyboard.insertText(`New line ${i}`); }
  await expect.poll(() => caretOffset(page, '.document-scroll')).toBeLessThan(4);
  const mask = await page.locator('.document-scroll').evaluate(el => getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage);
  expect(mask).toContain('linear-gradient');
});

test('a selection lifts the fade, and clicking a faded line moves there', async ({ page }) => {
  await page.locator('.downwrite-document p').nth(2).click();
  await page.keyboard.press('ControlOrMeta+Shift+F');
  const area = page.locator('.editing-area');
  await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
  await expect(area).toHaveAttribute('data-focus-lifted', '');
  await page.keyboard.press('ArrowRight');
  await expect(area).not.toHaveAttribute('data-focus-lifted');
  // A line well below the visible band, then back to the middle.
  const scroller = await page.locator('.document-scroll').boundingBox();
  await page.mouse.click(scroller!.x + scroller!.width / 2, scroller!.y + scroller!.height - 60);
  await expect.poll(() => caretOffset(page, '.document-scroll')).toBeLessThan(4);
});

test('focus mode centers the caret in Markdown source too', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+2');
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  await source.click();
  await page.keyboard.press('ControlOrMeta+Shift+F');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => caretOffset(page, '.cm-scroller')).toBeLessThan(4);
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.editing-area')).toHaveAttribute('data-focus-lifted', '');
});

test('settings open with the shortcut and are kept in the session', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+Comma');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await dialog.getByRole('tab', { name: 'Focus' }).click();
  await dialog.getByLabel('Lines shown above').selectOption('5');
  await dialog.getByRole('switch', { name: 'Keep the current line in the middle' }).click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').settings, SESSION)).toMatchObject({ linesAbove: 5, typewriter: false });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.keyboard.press('ControlOrMeta+Comma');
  await page.getByRole('tab', { name: 'Focus' }).click();
  await expect(page.getByLabel('Lines shown above')).toHaveValue('5');
});
