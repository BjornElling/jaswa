import { fileURLToPath } from 'node:url';
import { expect, test } from './test-fixtures';
import type { Locator } from './test-fixtures';

const account = fileURLToPath(new URL('./fixtures/rune-optimization-account.json', import.meta.url));

async function expectSuggestionsOff(field: Locator) {
  await expect(field).toHaveAttribute('autocomplete', 'off', { timeout: 2_000 });
  await expect(field).toHaveAttribute('autocorrect', 'off');
  await expect(field).toHaveAttribute('spellcheck', 'false');
  await expect(field).not.toHaveAttribute('list');
}

test('typed fields opt out of browser suggestions', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();

  await page.getByRole('button', { name: 'Report Issue', exact: true }).click();
  const report = page.getByRole('textbox', { name: 'What happened?' });
  await expect(report).toHaveValue('');
  await expectSuggestionsOff(report);
  await report.fill('Example report');
  await expect(report).toHaveValue('Example report');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Rune Optimization', exact: true }).click();
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();

  const dialog = page.getByRole('dialog');
  const fields = dialog.getByRole('spinbutton');
  const speedMaximum = dialog.getByRole('spinbutton', { name: 'Spd: at most', exact: true });
  const fieldBoxes = () => fields.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().toJSON()));
  await expect(speedMaximum).toHaveValue('');
  await speedMaximum.focus();
  await page.screenshot({ path: testInfo.outputPath('profile-blank.png') });
  const blankBoxes = await fieldBoxes();

  for (const field of await fields.all()) {
    await expectSuggestionsOff(field);
    await field.fill((await field.getAttribute('aria-label'))?.endsWith(': at most') ? '75000' : '100');
  }
  await speedMaximum.focus();
  await expect(speedMaximum).toHaveValue('75000');
  expect(await fieldBoxes()).toEqual(blankBoxes);
  await page.screenshot({ path: testInfo.outputPath('profile-filled.png') });
});
