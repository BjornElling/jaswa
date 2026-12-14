import { expect, test } from './test-fixtures';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * What the fight adds is said in full after a stat, even where CRI Rate stops at
 * 100 %: a copy near the cap with 30 custom points reads `(+30)`, not the few
 * points left under it (`MonsterStatSheet.added`). Typing the bonus moves nothing.
 */
const fixture = fileURLToPath(new URL('./fixtures/speed-account.json', import.meta.url));

test('a custom CRI Rate bonus past the cap is shown in full and moves nothing', async ({ page }, testInfo) => {
  const source = JSON.parse(readFileSync(fixture, 'utf8'));
  const unit = source.unit_list.find((entry: { unit_id: number }) => entry.unit_id === 1);
  unit.critical_rate = 90;
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.evaluate(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'custom-bonus.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)),
  });
  await page.getByRole('navigation').getByRole('button', { name: 'Rune Optimization', exact: true }).click();
  await page.getByLabel('Preset', { exact: true }).selectOption('scenario');
  await page.getByLabel('Monster', { exact: true }).selectOption('1');

  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  const criRate = requirements.locator('.stat-range[data-figure="criRate"]');
  const addition = criRate.locator('[data-stat="criRate"]');
  const shown = addition.locator('[aria-hidden="true"]');
  const field = requirements.getByLabel('Custom CRI Rate bonus (%)');
  const ranges = () => requirements.locator('.stat-range').evaluateAll((boxes) => boxes.map((box) => {
    const rect = box.getBoundingClientRect();
    /* From the page's top, since typing in a field lower down scrolls it into view. */
    return [rect.x + window.scrollX, rect.y + window.scrollY, rect.width, rect.height].map(Math.round).join(',');
  }));

  /* Nothing typed: no addition. */
  await expect(field).toHaveValue('');
  await expect(shown).toHaveCount(0);
  const panel = Number((await criRate.innerText()).match(/\d+/g)?.at(-1));
  expect(panel).toBeGreaterThan(70);
  const before = await ranges();
  await page.screenshot({ path: testInfo.outputPath('before-bonus.png') });

  /* 30 points on a copy past 70: the fight stops at 100, the addition says 30. */
  await field.fill('30');
  await expect(shown).toHaveText('(+30)');
  await expect(addition).toHaveAttribute('title', 'Custom bonus +30%.');
  expect(await ranges()).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('after-bonus.png') });

  /* The full field, 100 points, still fits the addition's box. */
  await field.fill('100');
  await expect(shown).toHaveText('(+100)');
  expect(await ranges()).toEqual(before);
  const [box, text] = await Promise.all([addition.evaluate((node) => node.getBoundingClientRect().width),
    shown.evaluate((node) => node.getBoundingClientRect().width)]);
  expect(text).toBeLessThanOrEqual(box + 0.5);
});
