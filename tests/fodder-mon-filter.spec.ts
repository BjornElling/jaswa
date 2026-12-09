import { expect, test } from './test-fixtures';
import { fileURLToPath } from 'node:url';

const account = fileURLToPath(new URL('./fixtures/fodder-mon-account.json', import.meta.url));

test('Fodder mon finds safe family fodder and keeps 2A fodder at 2A', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.evaluate(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await page.getByRole('button', { name: 'Monster Overview', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Monster Usage', exact: true }).click();

  const table = page.getByRole('table', { name: 'Monster numbers' });
  const filterGroup = page.getByRole('group', { name: 'Only show Numbers monsters if' });
  await expect(filterGroup.getByText('Fodder mon', { exact: true })).toBeVisible();

  await filterGroup.getByRole('checkbox', { name: 'Fodder mon' }).check();

  /* The Fire 2A pair is one level-one row with quantity two. The unawakened
     Fairy is valid fodder for the incomplete awakened Fairy, and the two
     Choco Knight copies are valid fodder for the incomplete Praline family.
     The lone Water and Fire Madeleine Cookies have no levelled copy of their
     element in either release. */
  await expect(table.locator('tbody tr')).toHaveCount(3);
  await expect(table.locator('tbody')).toContainText('Iselia (2A)');
  await expect(table.locator('tbody')).toContainText('×2');
  await expect(table.locator('tbody')).toContainText('Fairy');
  await expect(table.locator('tbody')).toContainText('Choco Knight (Fire)');
  await expect(table.locator('tbody')).not.toContainText('Elucia (2A)');
  await expect(table.locator('tbody')).not.toContainText('Elucia');
  await expect(table.locator('tbody')).not.toContainText('Madeleine Cookie');
});

for (const [targetId, candidateId, candidateName, candidatePortrait] of [
  [36013, 36613, 'Irren (Wind)', 'unit_icon_0232_1_3.png'],
  [36613, 36013, 'Übel (Wind)', 'unit_icon_0223_1_3.png'],
] as const) {
  test(`Fodder mon finds ${candidateName} for its alternate release`, async ({ page }, testInfo) => {
    await page.goto('/');
    await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
    const navigation = page.getByRole('navigation');
    const usage = navigation.getByRole('button', { name: 'Monster Usage', exact: true });
    await usage.click();
    await expect(page.getByText('Import your game data first.', { exact: false })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('empty.png') });
    await navigation.getByRole('button', { name: 'Home', exact: true }).click();

    const monster = (masterId: number, unitId: number, level: number) => ({
      unit_id: unitId, wizard_id: 7, unit_master_id: masterId, unit_level: level, class: 6,
      con: 600, atk: 600, def: 600, spd: 100, critical_rate: 15, critical_damage: 50, resist: 15, accuracy: 0,
      skills: [[1, 1]],
    });
    const profile = {
      wizard_id: 7,
      unit_list: [monster(targetId, 801, 40), monster(candidateId, 802, 1), monster(36612, 803, 1)],
      runes: [],
    };
    await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
      name: 'collaboration-fodder.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(profile)),
    });
    await expect(page.getByText('Currently loaded', { exact: true })).toBeVisible();
    await expect(page.getByText('Name information is missing', { exact: false })).toHaveCount(0);
    await usage.click();

    const rows = page.getByRole('table', { name: 'Monster numbers' }).locator('tbody tr').filter({ has: page.getByRole('button') });
    const group = page.getByRole('group', { name: 'Only show Numbers monsters if' });
    await expect(rows).toHaveCount(3);
    const candidateRow = rows.filter({ hasText: candidateName });
    await expect(candidateRow.getByRole('cell', { name: '0 / 11', exact: true })).toBeVisible();
    await expect(candidateRow.locator('.monster-portrait')).toHaveCSS('background-image',
      `url("${new URL(`/monster-images/${candidatePortrait}`, page.url())}")`);
    const before = await group.boundingBox();
    await page.screenshot({ path: testInfo.outputPath('before.png') });
    await group.getByRole('checkbox', { name: 'Fodder mon' }).check();
    await page.screenshot({ path: testInfo.outputPath('after.png') });
    expect(await group.boundingBox()).toEqual(before);
    await expect(rows).toHaveCount(1, { timeout: 5000 });
    await expect(rows.first()).toContainText(candidateName);
  });
}
