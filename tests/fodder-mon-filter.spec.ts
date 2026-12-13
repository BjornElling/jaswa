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

  /* The Fire 2A pair is one level-one row with quantity two, and so are the
     two Fire Choco Knights. Neither lineage has a Lv. 40, so each keeps one
     copy back and offers the other: both rows read ×1. The unawakened Fairy
     is valid fodder for the incomplete awakened Fairy, whose Lv. 40 means
     nothing is kept back. The lone Water and Fire Madeleine Cookies have no
     levelled copy of their element in either release. */
  await expect(table.locator('tbody tr')).toHaveCount(3);
  const rows = table.locator('tbody tr');
  await expect(rows.filter({ hasText: 'Iselia (2A)' })).toContainText('×1');
  await expect(rows.filter({ hasText: 'Choco Knight (Fire)' })).toContainText('×1');
  await expect(table.locator('tbody')).not.toContainText('×2');
  await expect(table.locator('tbody')).toContainText('Fairy');
  await expect(table.locator('tbody')).not.toContainText('Elucia (2A)');
  await expect(table.locator('tbody')).not.toContainText('Elucia');
  await expect(table.locator('tbody')).not.toContainText('Madeleine Cookie');
});

test('Fodder mon keeps one copy back, the Sealed Shrine Normal one first', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  const monster = (masterId: number, unitId: number, level: number) => ({
    unit_id: unitId, wizard_id: 7, unit_master_id: masterId, unit_level: level, class: 4,
    con: 600, atk: 600, def: 600, spd: 100, critical_rate: 15, critical_damage: 50, resist: 15, accuracy: 0,
    skills: [[1, 1]],
  });
  /* An unskilled Lv. 40 Fire Elucia wants fodder; three unlevelled Wind
     Fairies, one in each place, are alike in every other way, and no Wind
     Fairy is at Lv. 40. The Normal tab's copy is the one kept. It shares a row
     with the identical Inventory copy, which stays, one copy fewer. */
  const profile = {
    wizard_id: 7,
    unit_list: [monster(10112, 901, 40), monster(10103, 902, 1)],
    unit_storage_list: [{ unit_master_id: 10103, quantity: 1, class: 4 }],
    unit_storage_normal_list: [monster(10103, 903, 1)],
    runes: [],
  };
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'kept-copy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(profile)),
  });
  await expect(page.getByText('Currently loaded', { exact: true })).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Monster Usage', exact: true }).click();

  const table = page.getByRole('table', { name: 'Monster numbers' });
  const rows = table.locator('tbody tr');
  const merged = rows.filter({ hasText: 'Inventory / Sealed Shrine · Normal' });
  await expect(merged).toContainText('×2');
  await expect(rows.filter({ hasText: 'Sealed Shrine · Summoned' })).toContainText('×1');
  await page.screenshot({ path: testInfo.outputPath('before.png') });
  await page.getByRole('group', { name: 'Only show Numbers monsters if' })
    .getByRole('checkbox', { name: 'Fodder mon' }).check();
  await page.screenshot({ path: testInfo.outputPath('after.png') });
  await expect(rows).toHaveCount(2);
  await expect(table.locator('tbody')).not.toContainText('Sealed Shrine · Normal');
  await expect(rows.filter({ hasText: 'Inventory' })).toContainText('×1');
  await expect(rows.filter({ hasText: 'Sealed Shrine · Summoned' })).toContainText('×1');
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
