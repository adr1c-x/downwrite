import { test, expect } from '@playwright/test';

const sample = `# Project notes

Notes for the next release.

## Tasks

- [x] Review the draft
- [ ] Test the editor

## Schedule

| Task | Owner | Status |
| --- | --- | --- |
| Editing | Alex | Ready |
| Testing | Sam | In progress |
| Release | Jo | Planned |

## Reference

A paragraph with **bold text**, *emphasis*, and \`inline code\`.
`;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(content => {
    if (!localStorage.getItem('downwrite.session.v1')) localStorage.setItem('downwrite.session.v1', JSON.stringify({
      documents: [{ id: 'notes', name: 'Notes.md', path: null, content, savedContent: content, version: null, lineEnding: 'lf', bom: false, mode: 'visual' }],
      activeId: 'notes', theme: 'light', tabLayout: 'horizontal',
    }));
  }, sample);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Project notes' })).toBeVisible();
});

test('the rendered table is editable and changes survive source/visual switching', async ({ page }) => {
  const cell = page.locator('.downwrite-document td').first();
  await cell.click();
  await page.keyboard.press('Home'); await page.keyboard.insertText('Edited: ');
  await page.getByRole('button', { name: 'Table options', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Table options' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Add row', exact: true }).click();
  await page.getByRole('button', { name: 'Table options', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add column', exact: true }).click();
  await expect(page.locator('.downwrite-document tr')).toHaveCount(5);
  await expect(page.locator('.downwrite-document th')).toHaveCount(4);
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('Edited:');
  await page.getByRole('button', { name: 'Visual', exact: true }).click();
  await expect(page.locator('.downwrite-document td').first()).toContainText('Edited:');
  await expect(page.locator('.downwrite-document tr')).toHaveCount(5);
});

test('undo and redo work once per keystroke across both modes', async ({ page }) => {
  await page.getByRole('button', { name: 'New document' }).click();
  const visual = page.getByRole('textbox', { name: 'Visual document' });
  await visual.click(); await page.keyboard.insertText('First sentence.');
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source' });
  await source.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.insertText('\n\nSecond sentence.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(source).toContainText('First sentence.'); await expect(source).not.toContainText('Second sentence.');
  await page.keyboard.press('ControlOrMeta+Shift+z'); await expect(source).toContainText('Second sentence.');
  await page.getByRole('button', { name: 'Visual', exact: true }).click();
  await expect(visual).toContainText('Second sentence.');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(visual).toContainText('First sentence.'); await expect(visual).not.toContainText('Second sentence.');
});

test('tabs retain drafts and cancel/discard behave correctly', async ({ page }) => {
  await page.getByRole('button', { name: 'New document' }).click();
  await page.getByRole('textbox', { name: 'Visual document' }).fill('Keep this draft');
  await page.getByRole('tab', { name: 'Notes.md' }).click();
  await expect(page.getByRole('heading', { name: 'Project notes' })).toBeVisible();
  await page.getByRole('tab', { name: /Untitled.md/ }).click();
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toContainText('Keep this draft');
  await page.getByRole('button', { name: 'Close Untitled.md', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Untitled.md/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close Untitled.md', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Untitled.md/ })).toHaveCount(0);
});

test('drafts, source mode, and theme recover after reload', async ({ page }) => {
  await page.getByRole('button', { name: 'New document' }).click();
  await page.getByRole('textbox', { name: 'Visual document' }).fill('Recover these words');
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await page.getByRole('button', { name: 'View and document options' }).click();
  await page.getByRole('menuitem', { name: 'Dark theme', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  page.on('dialog', dialog => dialog.accept()); await page.reload();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('Recover these words');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('1 unsaved document recovered.')).toBeVisible();
});

test('native browser file import and downloaded Markdown save', async ({ page }) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Open file/ }).click();
  await (await chooser).setFiles({ name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from('# Imported file\n\n| Name | Value |\n| --- | --- |\n| Local | Works |\n') });
  await expect(page.getByRole('heading', { name: 'Imported file' })).toBeVisible();
  await page.locator('.downwrite-document td').first().fill('Updated');
  await page.evaluate(() => { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'View and document options' }).click(); await page.getByRole('menuitem', { name: /^Save(?! as)/ }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('sample.md');
  const stream = await saved.createReadStream(); const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString()).toContain('Updated');
  expect(Buffer.concat(chunks).toString()).toContain('|');
});

test('slash command inserts a structured table', async ({ page }) => {
  await page.getByRole('button', { name: 'New document' }).click();
  await page.getByRole('textbox', { name: 'Visual document' }).click();
  await page.keyboard.type('/table');
  await expect(page.getByRole('listbox', { name: 'Insert a block' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.downwrite-document table')).toBeVisible();
  await expect(page.locator('.downwrite-document tr')).toHaveCount(3);
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('|');
});

test('Visual asks before editing Markdown it would change, and keeps the file exact until then', async ({ page }) => {
  const input = '---\ntitle: Preserve me\n---\n\n<!-- important -->\n\n# Protected\n';
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('downwrite.session.v1') ?? 'null')?.documents.find((d: { name: string }) => d.name === 'advanced.md')?.content);
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: /Open file/ }).click();
  await (await chooser).setFiles({ name: 'advanced.md', mimeType: 'text/markdown', buffer: Buffer.from(input) });
  const visual = page.getByRole('textbox', { name: 'Visual document' });
  await expect(page.getByText('Read-only: editing here would change this file. YAML front matter on line 1 turns into a heading; HTML (comments) on line 5 is removed.')).toBeVisible();
  await expect(visual).toHaveAttribute('contenteditable', 'false');
  await page.getByRole('button', { name: 'Edit Anyway…' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit in Visual anyway?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(visual).toHaveAttribute('contenteditable', 'false');
  await page.getByRole('button', { name: 'Open Source' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('title: Preserve me');
  await expect.poll(stored).toBe(input);
  await page.getByRole('button', { name: 'Visual', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Anyway…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit Anyway' }).click();
  await expect(visual).toHaveAttribute('contenteditable', 'true');
  await expect(page.getByText(/Read-only: editing here/)).toHaveCount(0);
  expect(await stored()).toBe(input);
});

test('made-up tags and escaped brackets stay editable and unchanged in Visual', async ({ page }) => {
  const input = '**Generalizes** `project-planning/ado`\nText in \\[`devops-workflow.md`\\] ([devops-workflow.md](http://devops-workflow.md))\n<initiative>\n\nMore text';
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: /Open file/ }).click();
  await (await chooser).setFiles({ name: 'plain.md', mimeType: 'text/markdown', buffer: Buffer.from(input) });
  const visual = page.getByRole('textbox', { name: 'Visual document' });
  await expect(visual).toHaveAttribute('contenteditable', 'true');
  await expect(page.locator('.syntax-notice')).toHaveCount(0);
  await visual.getByText('More text').click(); await page.keyboard.press('End'); await page.keyboard.insertText('!');
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('downwrite.session.v1') ?? 'null')?.documents.find((d: { name: string }) => d.name === 'plain.md')?.content)).toBe(input + '!');
});

test('light and dark layouts have no horizontal document overflow or runtime errors', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.getByRole('button', { name: 'View and document options' }).click();
  await page.getByRole('menuitem', { name: 'Light theme', exact: true }).click();
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/downwrite-light.png', fullPage: true });
  await page.getByRole('button', { name: 'View and document options' }).click();
  await page.getByRole('menuitem', { name: 'Dark theme', exact: true }).click();
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/downwrite-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Use sidebar tabs' }).click();
  await expect(page.getByText('Not saved', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/downwrite-sidebar.png', fullPage: true });
  await page.setViewportSize({ width: 720, height: 720 });
  await page.locator('.downwrite-document td').first().click();
  expect(await page.getByRole('toolbar').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/downwrite-compact.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});


test('one toolbar and optional sidebar tabs preserve edits and keyboard navigation', async ({ page }) => {
  await expect(page.getByRole('toolbar')).toHaveCount(1);
  // Toolbar text and controls follow the platform metrics in platform.css.
  const metric = (name: string) => page.evaluate(token => getComputedStyle(document.documentElement).getPropertyValue(token).trim(), name);
  expect(await page.getByRole('button', { name: 'Visual', exact: true }).evaluate(el => getComputedStyle(el).fontSize)).toBe(await metric('--ui-size'));
  expect(`${await page.getByRole('button', { name: 'Undo', exact: true }).evaluate(el => el.getBoundingClientRect().height)}px`).toBe(await metric('--control-h'));
  await expect(page.getByRole('complementary', { name: 'Sidebar tabs' })).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'horizontal');
  await expect(page.locator('.brand, .document-meta, .outline, .page-end')).toHaveCount(0);
  await page.getByRole('button', { name: 'New document' }).click();
  await page.getByRole('textbox', { name: 'Visual document' }).fill('Layout draft');
  await page.getByRole('button', { name: 'Use sidebar tabs' }).click();
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
  await expect(page.getByRole('complementary', { name: 'Sidebar tabs' })).toBeVisible();
  await expect(page.getByRole('toolbar')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toBeEmpty();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toContainText('Layout draft');
  await page.getByRole('tab', { name: /Untitled.md/ }).focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('tab', { name: 'Notes.md' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Project notes' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab', { name: /Untitled.md/ })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toContainText('Layout draft');
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  page.on('dialog', dialog => dialog.accept());
  await page.reload();
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toContainText('Layout draft');
  await page.getByRole('button', { name: 'Use horizontal tabs' }).click();
  await expect(page.getByRole('complementary', { name: 'Sidebar tabs' })).toHaveCount(0);
});

test('new sessions start with a blank document', async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:1420');
  await expect(page.getByRole('tab', { name: 'Untitled.md' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Visual document' })).toBeEmpty();
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'horizontal');
  await expect(page.getByRole('heading')).toHaveCount(0);
  await page.close();
});

test('authoring shortcuts format blocks, switch modes and documents, and open the reference', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Visual document' });
  await page.getByRole('button', { name: 'New document' }).click();
  await editor.click();
  await page.keyboard.type('Title');
  await page.keyboard.press('ControlOrMeta+Alt+Digit1');
  await expect(editor.locator('h1')).toHaveText('Title');
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.type('Item');
  await page.keyboard.press('ControlOrMeta+Shift+Digit8');
  await expect(editor.locator('ul li')).toHaveText('Item');
  await page.keyboard.press('ControlOrMeta+Shift+KeyX');
  await page.keyboard.press('ControlOrMeta+Digit2');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('# Title');
  await expect(page.getByRole('textbox', { name: 'Markdown source' })).toContainText('- Item');
  await page.keyboard.press('ControlOrMeta+Digit1');
  await expect(editor).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+BracketLeft');
  await expect(page.getByRole('tab', { name: 'Notes.md' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(page.getByRole('complementary', { name: 'Sidebar tabs' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Slash');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toContainText('Heading 1 / 2 / 3');
});
