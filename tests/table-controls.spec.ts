import { test, expect, type Page } from '@playwright/test';

async function load(page: Page, content: string) {
  await page.addInitScript(markdown => {
    if (!localStorage.getItem('downwrite.session.v1')) localStorage.setItem('downwrite.session.v1', JSON.stringify({
      documents: [{ id: 'tables', name: 'Tables.md', path: null, content: markdown, savedContent: markdown, version: null, lineEnding: 'lf', bom: false, mode: 'visual' }],
      activeId: 'tables', theme: 'light', tabLayout: 'horizontal',
    }));
  }, content);
  await page.goto('/');
  await expect(page.locator('.downwrite-document table').first()).toBeVisible();
}

const twoTables = '# Table controls\n\n| First A | First B |\n| --- | --- |\n| Keep A | Keep B |\n\n| Second A | Second B |\n| --- | --- |\n| Second row | Value |\n| Last row | Last value |\n';

test('hover menus act on their own table, column and row and support undo', async ({ page }) => {
  await load(page, twoTables);
  const tables = page.locator('.downwrite-document table');
  await tables.first().locator('td').first().click();
  await tables.nth(1).locator('th').nth(1).hover();
  await page.getByRole('button', { name: 'Column actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Insert column left', exact: true }).click();
  await expect(tables.first().locator('th')).toHaveCount(2);
  await expect(tables.nth(1).locator('th')).toHaveCount(3);
  await expect(tables.nth(1).locator('th').nth(2)).toHaveText('Second B');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(tables.nth(1).locator('th')).toHaveCount(2);
  await tables.nth(1).locator('td').first().hover();
  await page.getByRole('button', { name: 'Row actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete row', exact: true }).click();
  await expect(tables.nth(1).locator('tr')).toHaveCount(2);
  await expect(tables.first()).toContainText('Keep A');
  await expect(tables.nth(1)).not.toContainText('Second row');
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('Last row');
  await page.getByRole('button', { name: 'Visual', exact: true }).click();
  await expect(tables.nth(1).locator('tr')).toHaveCount(2);
});

test('wide tables scroll locally; resizing is transient and leaves the file clean', async ({ page }) => {
  const headers = Array.from({ length: 14 }, (_, i) => `Column ${i + 1}`);
  const content = `# Wide table\n\n| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |\n| ${headers.map((_, i) => `Value ${i + 1}`).join(' | ')} |\n`;
  await load(page, content);
  await page.setViewportSize({ width: 720, height: 720 });
  const wrapper = page.locator('.tableWrapper');
  await expect.poll(() => wrapper.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.locator('.document-scroll').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const first = page.locator('.downwrite-document th').first();
  const before = (await first.boundingBox())!;
  await page.mouse.move(before.x + before.width - 1, before.y + 16);
  await expect(page.locator('.column-resize-handle').first()).toBeVisible();
  await page.mouse.down();
  await page.mouse.move(before.x + before.width + 69, before.y + 16, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await first.boundingBox())!.width).toBeGreaterThan(before.width + 50);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Tables.md', exact: true })).toBeVisible();
  await expect(page.getByLabel('Unsaved changes')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('downwrite.session.v1')!).documents[0].content)).toBe(content);
  const grown = (await first.boundingBox())!;
  await page.mouse.move(grown.x + grown.width - 1, grown.y + 16);
  await page.mouse.down();
  await page.mouse.move(grown.x + 89, grown.y + 16, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await first.boundingBox())!.width).toBeLessThan(110);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await page.reload();
  await expect.poll(async () => (await first.boundingBox())!.width).toBeCloseTo(160, 0);
  await wrapper.evaluate(el => { el.scrollLeft = 1600; });
  const last = page.locator('.downwrite-document th').last();
  await last.hover();
  const lastBox = (await last.boundingBox())!;
  const grip = page.getByRole('button', { name: 'Column actions', exact: true });
  await expect(grip).toBeVisible();
  const gripBox = (await grip.boundingBox())!;
  expect(Math.abs(gripBox.x + gripBox.width / 2 - (lastBox.x + lastBox.width / 2))).toBeLessThan(3);
  await grip.click();
  await page.getByRole('menuitem', { name: 'Delete column', exact: true }).click();
  await expect(page.locator('.downwrite-document th')).toHaveCount(13);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.downwrite-document th')).toHaveCount(14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('edge plus controls append rows and columns', async ({ page }) => {
  await load(page, '| A | B |\n| --- | --- |\n| 1 | 2 |\n');
  await page.locator('.downwrite-document td').last().hover();
  await page.getByRole('button', { name: 'Add row at end', exact: true }).click();
  await expect(page.locator('.downwrite-document tr')).toHaveCount(3);
  await page.locator('.downwrite-document th').last().hover();
  await page.getByRole('button', { name: 'Add column at end', exact: true }).click();
  await expect(page.locator('.downwrite-document th')).toHaveCount(3);
});

test('overflow preserves formatting selection and offers keyboard-accessible table actions', async ({ page }) => {
  await load(page, twoTables);
  await page.setViewportSize({ width: 720, height: 720 });
  await page.locator('.downwrite-document td').first().click();
  await page.keyboard.press('Home'); await page.keyboard.press('Shift+End');
  await page.getByRole('button', { name: 'View and document options' }).click();
  await page.getByRole('menuitem', { name: 'Strikethrough', exact: true }).click();
  await expect(page.locator('.downwrite-document td').first().locator('s')).toHaveText('Keep A');
  await page.getByRole('button', { name: 'Table options' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: 'Table options' })).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.getByRole('menuitem', { name: 'Add row', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.downwrite-document table').first().locator('tr')).toHaveCount(3);
  expect(await page.getByRole('toolbar').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'View and document options' }).click();
  await page.getByRole('menuitem', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('menu', { name: 'More actions' })).toBeHidden();
  await page.screenshot({ path: 'test-results/downwrite-luma-table-dark-narrow.png', fullPage: true });
});
