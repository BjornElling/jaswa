import { chooseGraphicsCard, expect, openSettingsBar, test } from './test-fixtures';
import type { Locator, Page } from './test-fixtures';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Rune Optimization's own contracts (`docs/RUNE-OPTIMIZATION.md` §8).
 *
 * The ones held here are the ones a reader of the code cannot see fail: that a
 * change made for one calculation never writes itself back into the monster's
 * profile; that the settings the page does own survive a reload; that the table
 * answers the question on screen and says when it no longer does; and that
 * choosing a build, or a requirement, moves nothing but what was chosen.
 */

const account = fileURLToPath(new URL('./fixtures/rune-optimization-account.json', import.meta.url));

test('community rune mains stay suggestions until the user chooses them', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  await requirements.screenshot({ path: testInfo.outputPath('unstated-rune-mains.png') });
  for (const slot of [2, 4, 6]) {
    await expect(requirements.getByRole('button', { name: new RegExp(`^Slot ${slot} main stat:`) }))
      .toHaveAttribute('aria-label', `Slot ${slot} main stat: Any`);
  }
  /* The population's shares live on the game statistics overlay, not under the slots. */
  await expect(requirements.locator('.rune-optimization-slot').first()).not.toContainText(/\d+\s?%/);
  await page.getByRole('button', { name: 'Open profile' }).click();
  const dialog = page.getByRole('dialog');
  const gear = dialog.locator('.overlay-gear');
  await expect(gear.getByRole('button', { name: /: Default$/ })).toHaveCount(8);
  await expect(dialog.locator('.token-choice-pill')).toHaveCount(0);
  await dialog.screenshot({ path: testInfo.outputPath('empty-profile.png') });
  await dialog.getByRole('spinbutton', { name: 'Spd: at least', exact: true }).fill('150');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  expect((await storedPreferences(page))?.monsterPreferences).toEqual({
    scenario: { 11: { unitId: '11', statTargets: { spd: 150 } } },
  });
  await page.getByRole('button', { name: 'Open profile' }).click();
  const before = await box(gear);
  for (const slot of [2, 4, 6]) {
    const field = dialog.getByRole('button', { name: new RegExp(`^Slot ${slot} main stat:`) });
    await field.click();
    const menu = page.getByRole('menu', { name: `Slot ${slot} main stat` });
    const options = await menu.getByRole('menuitem').allTextContents();
    await page.keyboard.press('Escape');
    for (const option of options) {
      await field.click();
      await menu.getByRole('menuitem', { name: option, exact: true }).click();
    }
    expect(await box(gear)).toEqual(before);
  }
  await dialog.screenshot({ path: testInfo.outputPath('all-rune-mains-profile.png') });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await requirements.screenshot({ path: testInfo.outputPath('user-rune-mains.png') });
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  for (const slot of [2, 4, 6]) {
    await expect(requirements.getByRole('button', { name: new RegExp(`^Slot ${slot} main stat:`) }))
      .not.toHaveAttribute('aria-label', `Slot ${slot} main stat: Any`);
  }
});

test('equal Gem plans preserve the rune for its strongest role', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  const data = JSON.parse(readFileSync(account, 'utf8'));
  data.unit_list = data.unit_list.map((unit: Record<string, unknown>) => ({ ...unit, runes: [] }));
  data.runes = Array.from({ length: 6 }, (_, at) => ({
    ...data.runes.find((rune: { slot_no: number }) => rune.slot_no === at + 1),
    rune_id: 9000 + at, occupied_id: 0, upgrade_curr: 15, set_id: at < 4 ? 5 : 4,
    pri_eff: [[3, 160], [4, 63], [5, 160], [10, 80], [1, 2448], [4, 63]][at],
    prefix_eff: [0, 0],
    sec_eff: at === 1 ? [[2, 6, 0, 0], [5, 34, 0, 0], [9, 17, 0, 0], [11, 6, 0, 0]]
      : at === 2 ? [[2, 6, 0, 0], [9, 17, 0, 0], [10, 14, 0, 0], [8, 6, 0, 0]]
        : [[2, 6, 0, 0], [9, 17, 0, 0], [8, 6, 0, 0], at === 0 ? [10, 14, 0, 0] : [5, 34, 0, 0]],
  }));
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'gem-tie.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.getByText('gem-tie.json', { exact: false }).first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  await page.getByRole('button', { name: /^Slot 4 main stat:/ }).click();
  await page.getByRole('menuitem', { name: 'CtD%', exact: true }).click();
  for (const input of await requirements.locator('.stat-ranges input[type="number"]').all()) await input.fill('');
  await page.getByLabel('Rank by', { exact: true }).selectOption('dmg');
  const settings = page.getByRole('complementary', { name: 'Settings' });
  await settings.getByRole('radio', { name: 'Theoretical', exact: true }).first().check();
  const before = await box(requirements);
  await page.screenshot({ path: testInfo.outputPath('gem-tie-before.png'), fullPage: true });
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const modifications = page.getByRole('region', { name: 'Slot 2 modifications' });
  await page.screenshot({ path: testInfo.outputPath('gem-tie-result.png'), fullPage: true });
  await expect(modifications).toContainText(/Resistance\s*\+6%/);
  await expect(modifications).toContainText('CRI Dmg');
  await page.keyboard.press('Escape');
  expect(await box(requirements)).toEqual(before);
  /* Slots 2, 4 and 6's mains follow the sets; the monster wears no rune, so `Now` names none. */
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show build 1', exact: true }) })
    .locator('.rune-optimization-build-mains')).toHaveText('(Atk%/CtD%/Atk%)');
  await expect(table.locator('.rune-optimization-current .rune-optimization-build-mains')).toHaveCount(0);
});

/* The fixture's profiles name no figure to rank by, and the page never picks one,
   so a search first names one. SPD is the figure these searches were written
   against. A figure already chosen is the test's own and stays. */
async function rankUnranked(page: Page, figure = 'spd') {
  const rank = page.getByLabel('Rank by', { exact: true });
  if (await rank.inputValue() === '') await rank.selectOption(figure);
}

test('a Speed ceiling cannot be met by gemming the same stat down', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await chooseGraphicsCard(page, false);
  const data = JSON.parse(readFileSync(account, 'utf8'));
  data.unit_list = data.unit_list.map((unit: Record<string, unknown>) => ({ ...unit, runes: [] }));
  data.runes = Array.from({ length: 6 }, (_, at) => ({
    ...data.runes.find((rune: { slot_no: number }) => rune.slot_no === at + 1),
    rune_id: 9100 + at, occupied_id: 0, upgrade_curr: 15, set_id: at < 4 ? 5 : 4,
    pri_eff: [[3, 160], [4, 63], [5, 160], [10, 80], [1, 2448], [4, 63]][at],
    prefix_eff: [0, 0],
    sec_eff: [[8, 10, at === 1 ? 1 : 0, 5], [2, 8, 0, 0], [9, 6, 0, 0], [12, 8, 0, 0]],
  }));
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'same-stat-gem.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await setCraftCredit(page, 'Enchanted Gem', 'Hero', 'maximum');
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  for (const input of await requirements.locator('.stat-ranges input[type="number"]').all()) await input.fill('');
  await rankUnranked(page);
  await page.getByRole('complementary', { name: 'Settings' }).getByRole('radio', { name: 'Theoretical', exact: true }).first().check();
  await expect(page.getByLabel('Gems: theoretical item', { exact: true })).toHaveText('Hero · Best');
  await page.getByLabel('Allow changing a gemmed stat').uncheck();
  await page.getByLabel('Can gem away speed').uncheck();
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Slot 2 modifications' })).toContainText('As it is');
  await page.screenshot({ path: testInfo.outputPath('same-stat-gem-unchanged.png'), fullPage: true });
  await page.keyboard.press('Escape');
  const table = page.getByRole('table', { name: 'Rune builds' });
  const headers = await table.getByRole('columnheader').allInnerTexts();
  const speedAt = headers.findIndex((text) => text.trim() === 'SPD');
  expect(speedAt).toBeGreaterThan(0);
  const result = table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show build 1', exact: true }) });
  const speed = Number((await result.getByRole('cell').nth(speedAt).innerText()).replace(/\D/g, ''));
  expect(speed).toBeGreaterThan(190);
  const before = await box(requirements);
  await page.getByLabel('Spd: at most', { exact: true }).fill(String(speed - 1));
  await page.screenshot({ path: testInfo.outputPath('same-stat-gem-ceiling-before.png'), fullPage: true });
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText('No build meets every requirement.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toHaveCount(0);
  expect(await box(requirements)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('same-stat-gem-ceiling-after.png'), fullPage: true });
});

async function freshWorkspace(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.evaluate(async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    await new Promise((resolve) => {
      const request = indexedDB.deleteDatabase('jaswa-local');
      request.onsuccess = request.onerror = request.onblocked = () => resolve(undefined);
    });
  });
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
}

async function openOptimization(page: Page) {
  await page.getByRole('navigation').getByRole('button', { name: 'Rune Optimization' }).click();
  await expect(page.getByRole('heading', { name: 'Rune Optimization', exact: true })).toBeVisible();
}

/* A Theoretical item is Settings' craft credit, so a calculation that needs a
   particular one sets it there, as the user would. */
async function setCraftCredit(page: Page, kind: 'Enchanted Gem' | 'Grindstone', grade: string, roll?: string) {
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click();
  await openSettingsBar(page, 'Gems & Grindstones');
  const card = page.getByRole('region', { name: kind, exact: true });
  await card.getByLabel('Grade', { exact: true }).selectOption(grade);
  if (roll) await card.getByLabel('Roll', { exact: true }).selectOption(roll);
}

/* In page coordinates, not the viewport's: Playwright scrolls a control into view
   before clicking it, and a box that moved only because the page scrolled has not
   moved under the user. */
async function box(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x + window.scrollX, y: rect.y + window.scrollY, width: rect.width, height: rect.height };
  });
}

function storedPreferences(page: Page) {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem('jaswa-preferences');
    return raw ? JSON.parse(raw) as Record<string, unknown> : undefined;
  });
}

test('without an import the page says what it needs', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await openOptimization(page);
  await expect(page.getByText('Import your game data first.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('optimization-no-import.png'), fullPage: true });
});

test('engraving a build moves its runes into the saved account and survives reload', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  /* 11 is off Scenario's empty list, so it borrows 12's runes only when included. */
  await page.getByRole('checkbox', { name: 'Include runes already engraved in Scenario', exact: true }).check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const count = await page.getByRole('button', { name: /^Show build \d+$/ }).count();
  let chosen = 0;
  for (let index = 1; index <= count; index += 1) {
    await page.getByRole('button', { name: `Show build ${index}`, exact: true }).click();
    if (await page.getByRole('dialog', { name: `Build ${index}` }).locator('.rune-build-card-where-value .monster-link').count()) {
      chosen = index;
      break;
    }
    await page.keyboard.press('Escape');
  }
  expect(chosen).toBeGreaterThan(0);
  const detail = page.getByRole('dialog', { name: `Build ${chosen}` });
  const action = detail.getByRole('button', { name: 'Engrave on monster' });
  await expect(action).toBeEnabled();
  await expect(detail.locator('.rune-build-card-where-value .monster-link').first()).toBeVisible();
  const cards = detail.locator('.rune-build-card');
  const cardBoxes = () => cards.evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return [rect.x, rect.y, rect.width, rect.height].map(Math.round).join(',');
  }));
  const previously = detail.locator('.rune-build-card-where[data-visible="true"]').filter({ hasText: 'Previously' });
  /* Nothing has moved since the import, so no card has a past to report. */
  await expect(previously).toHaveCount(0);
  const before = await box(detail.locator('.rune-build-head'));
  const cardsBefore = await cardBoxes();
  const buttonBefore = await box(action);
  await page.screenshot({ path: testInfo.outputPath('engrave-before.png') });
  await action.click();

  /* The overlay stays open; the button is the confirmation, in green. */
  const engraved = detail.getByRole('button', { name: 'Engraved', exact: true });
  await expect(engraved).toBeDisabled();
  await expect(engraved).toHaveAttribute('data-done', 'true');
  await expect(detail.locator('.rune-build-card-where-value').filter({ hasText: 'This monster' })).toHaveCount(6);
  /* Each rune that moved names where the import had it; one that was already
     on this monster has nothing to say. */
  await expect(previously.first()).toBeVisible();
  await expect(previously.locator('.monster-link').first()).toBeVisible();
  const moved = await previously.count();
  expect(moved).toBeGreaterThan(0);
  expect(moved).toBeLessThanOrEqual(6);
  expect(await box(detail.locator('.rune-build-head'))).toEqual(before);
  expect(await cardBoxes()).toEqual(cardsBefore);
  expect(await box(engraved)).toEqual(buttonBefore);
  await page.screenshot({ path: testInfo.outputPath('engrave-after.png') });

  /* Reopened after a reload, the build still says where its runes came from. */
  await page.reload();
  await openOptimization(page);
  await expect(page.getByLabel('Monster', { exact: true })).toHaveValue('11');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: `Show build ${chosen}`, exact: true }).click();
  await expect(previously).toHaveCount(moved);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  const stored = await page.evaluate(async () => new Promise<{ runes: Array<{ rune_id: number; occupied_id: number; occupied_type: number }>; unit_list: Array<{ unit_id: number; runes: Array<{ rune_id: number }> }>; localChanges?: { scenarioRuneOwners?: Record<string, string | null> } }>((resolve) => {
    const request = indexedDB.open('jaswa-local', 1);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('workspace', 'readonly').objectStore('workspace').get('imported-game');
      read.onsuccess = () => { resolve({ ...read.result.data, localChanges: read.result.localChanges }); db.close(); };
    };
  }));
  const effectiveRunes = stored.runes.map((rune) => {
    const owners = stored.localChanges?.scenarioRuneOwners ?? {};
    if (!Object.hasOwn(owners, String(rune.rune_id))) return rune;
    const owner = owners[String(rune.rune_id)];
    return { ...rune, occupied_type: owner === null ? 2 : 1, occupied_id: owner === null ? 0 : Number(owner) };
  });
  const onMonster = effectiveRunes.filter((rune) => rune.occupied_type === 1 && rune.occupied_id === 11);
  expect(onMonster).toHaveLength(6);
  const original = JSON.parse(readFileSync(account, 'utf8')) as { unit_list: Array<{ runes: Array<{ rune_id: number; occupied_id: number }> }> };
  const imported = original.unit_list.flatMap((unit) => unit.runes);
  expect(onMonster.some((rune) => imported.some((old) => old.rune_id === rune.rune_id && old.occupied_id === 12))).toBe(true);
  expect(effectiveRunes.some((rune) => rune.occupied_type === 2 && imported.some((old) =>
    old.rune_id === rune.rune_id && old.occupied_id === 11))).toBe(true);
  const source = JSON.parse(readFileSync(account, 'utf8'));
  const observed = new Map([...source.runes, ...source.unit_list.flatMap((unit: { runes: unknown[] }) => unit.runes)]
    .map((rune) => [rune.rune_id, rune]));
  expect(stored.runes).toEqual([...observed.values()]);
  for (const unit of stored.unit_list) expect(unit.runes.map((rune) => rune.rune_id).sort())
    .toEqual(stored.runes.filter((rune) => rune.occupied_type === 1 && rune.occupied_id === unit.unit_id)
      .map((rune) => rune.rune_id).sort());

  /* A fresh import is the account as the game has it: nothing has moved, and no
     card remembers a place from the import before. */
  await page.getByRole('button', { name: 'Home', exact: true }).first().click();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await page.getByRole('dialog').getByRole('button', { name: 'Replace data', exact: true }).click();
  await openOptimization(page);
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: `Show build ${chosen}`, exact: true }).click();
  await expect(detail.getByRole('button', { name: 'Engrave on monster' })).toBeEnabled();
  await expect(previously).toHaveCount(0);
});

test('live synchronization explains why engraving is unavailable', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.route((url) => url.origin === 'http://127.0.0.1:37654' && (url.pathname === '/health' || url.pathname === '/profile'), (route) => route.fulfill({ status: 503, body: '' }));
  await freshWorkspace(page);
  await page.evaluate(() => {
    const preferences = JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}');
    localStorage.setItem('jaswa-preferences', JSON.stringify({ ...preferences, importRoute: 'direct', directImportMode: 'live',
      updatedAt: new Date(Date.now() + 1000).toISOString() }));
  });
  await page.reload();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Build 1' });
  /* The one reason every control live sync turns off gives. */
  const reason = 'Always synchronized is on, so this comes from the game.';
  const engrave = detail.getByRole('button', { name: 'Engrave on monster' });
  await expect(engrave).toBeDisabled();
  await expect(engrave).toHaveAttribute('title', reason);
  await expect(detail.getByRole('img', { name: reason, exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('engrave-live-disabled.png') });
});

test('finds builds from the profile, keeps the profile untouched, and moves nothing it did not choose', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);

  /* Nothing is chosen until a monster is: no requirements to show, nothing to find. */
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('optimization-empty.png'), fullPage: true });

  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  await expect(requirements).toBeVisible();
  /* This copy has no profile, so the builds are open and the figures are its own. */
  await expect(requirements.getByText('The profile names no build, so any will do')).toBeVisible();

  /* Intangible runes, Immemorial items and a new gemmed stat are allowed until the owner says not. */
  await expect(requirements.getByLabel('Allow Intangible runes')).toBeChecked();
  await expect(requirements.getByLabel('Allow Immemorial Gems and Grindstones')).toBeChecked();
  await expect(requirements.getByLabel('Allow changing a gemmed stat')).toBeChecked();
  await expect(requirements.getByLabel('Can gem away speed')).not.toBeChecked();
  /* It asks about a Gem, so it waits while no Gem is counted. */
  await expect(requirements.getByLabel('Allow changing a gemmed stat')).toBeDisabled();
  await expect(requirements.getByLabel('Can gem away speed')).toBeDisabled();

  /* A requirement changes the calculation without moving its panel. */
  const panelBefore = await box(requirements);
  await requirements.getByLabel('Allow Intangible runes').uncheck();
  expect(await box(requirements)).toEqual(panelBefore);

  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table.getByRole('row')).not.toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: 'builds checked' })).toContainText('Processor');
  await expect(table.getByRole('row', { name: /^Now/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-results.png'), fullPage: true });

  /* Choosing a build opens its six runes in an overlay, in the game's circle, with
     what the build assumes beside them; closing it hands focus back to the row and
     leaves the table where it was. */
  const tableBefore = await box(table);
  const opener = page.getByRole('button', { name: 'Show build 1', exact: true });
  await opener.click();
  const detail = page.getByRole('dialog', { name: 'Build 1' });
  await expect(detail).toBeVisible();
  const circle = detail.getByRole('list', { name: 'Runes' });
  await expect(circle.getByRole('listitem', { name: /^Slot \d$/ })).toHaveCount(6);
  /* Slot 1 sits above slot 4, and slot 2 to the right of slot 6, as in the game. */
  const [slot1, slot2, slot4, slot6] = await Promise.all([1, 2, 4, 6]
    .map((slot) => box(circle.getByRole('listitem', { name: `Slot ${slot}`, exact: true }))));
  expect(slot1.y).toBeLessThan(slot4.y);
  expect(slot1.x).toBe(slot4.x);
  expect(slot2.x).toBeGreaterThan(slot1.x);
  expect(slot6.x).toBeLessThan(slot1.x);
  const changes = detail.getByRole('region', { name: 'Modifications' });
  await expect(changes.getByRole('region', { name: /^Slot \d modifications$/ })).toHaveCount(6);
  await detail.locator('img').evaluateAll((images) => Promise.all(images.map((image) => (image as HTMLImageElement).decode().catch(() => undefined))));
  await detail.locator('.rune-build-centre .monster-portrait').evaluate(async (element) => {
    const background = getComputedStyle(element).backgroundImage;
    if (background === 'none') return;
    const image = new Image();
    image.src = background.slice(5, -2);
    await image.decode().catch(() => undefined);
  });
  await page.screenshot({ path: testInfo.outputPath('optimization-build.png') });
  const monsterLink = detail.locator('.rune-build-centre').getByRole('button');
  const centreBefore = await box(detail.locator('.rune-build-centre'));
  await monsterLink.locator('.rune-build-centre-name').click();
  const monsterDetail = page.getByRole('dialog').filter({ has: page.locator('#monster-overlay-title') });
  await expect(monsterDetail).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-monster.png') });
  await page.keyboard.press('Escape');
  await expect(monsterDetail).toBeHidden();
  await expect(monsterLink).toBeFocused();
  expect(await box(detail.locator('.rune-build-centre'))).toEqual(centreBefore);
  await page.screenshot({ path: testInfo.outputPath('optimization-build-return.png') });
  await monsterLink.locator('.monster-portrait').click();
  await expect(monsterDetail).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-monster-from-portrait.png') });
  await page.keyboard.press('Escape');
  await expect(monsterLink).toBeFocused();
  expect(await box(detail.locator('.rune-build-centre'))).toEqual(centreBefore);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await box(table)).toEqual(tableBefore);

  /* The table holds the best builds by one figure, so its headers do not sort it:
     another figure to rank by is another question. Choosing it empties the table and
     starts nothing; Calculate answers it (`AGENTS.md` §5). */
  const ranked = (await table.getByRole('columnheader').allInnerTexts()).map((text) => text.trim());
  await expect(table.locator('thead th[aria-sort]')).toHaveCount(1);
  await expect(table.locator('thead button')).toHaveCount(0);
  /* The search was ranked by SPD; choosing it again starts nothing. */
  await expect(page.getByLabel('Rank by', { exact: true })).toHaveValue('spd');
  await page.getByLabel('Rank by', { exact: true }).selectOption('spd');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeEnabled();
  const ehpAt = ranked.indexOf('E.HP');
  const buildRows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  const column = (at: number) => buildRows.evaluateAll((rows, index) =>
    rows.map((row) => Number((row.children[index] as HTMLElement).innerText.replace(/\D/g, ''))), at);
  const bySpeed = await column(ehpAt);
  const headingColour = (name: string) => table.getByRole('columnheader', { name, exact: true })
    .locator('.rank-heading').evaluate((element) => getComputedStyle(element).color);
  const labelsBefore = await Promise.all((await table.locator('.rank-heading-label').all()).map(box));
  expect(await headingColour('Spd')).not.toBe(await headingColour('E.HP'));
  await page.getByLabel('Rank by', { exact: true }).selectOption('ehp');
  await expect(table).toBeHidden();
  await expect(page.locator('.rune-optimization-stale')).toHaveAttribute('data-shown', 'true');
  /* Asking the SPD question again shows its table again, without a search. */
  await page.getByLabel('Rank by', { exact: true }).selectOption('spd');
  await expect(table).toBeVisible();
  expect(await column(ehpAt)).toEqual(bySpeed);
  await page.getByLabel('Rank by', { exact: true }).selectOption('ehp');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(table.getByRole('columnheader', { name: 'E.HP', exact: true })).toHaveAttribute('aria-sort', 'descending');
  /* The clear ink and the mark move to the new column; no heading moves with them. */
  await expect(table.getByRole('columnheader', { name: 'Spd', exact: true })).not.toHaveAttribute('aria-sort');
  expect(await Promise.all((await table.locator('.rank-heading-label').all()).map(box))).toEqual(labelsBefore);
  expect(await headingColour('E.HP')).not.toBe(await headingColour('Spd'));
  expect(await table.getByRole('columnheader', { name: 'E.HP', exact: true }).locator('.sort-mark')
    .getAttribute('data-direction')).toBe('descending');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeEnabled();
  await expect(page.locator('.rune-optimization-stale')).not.toHaveAttribute('data-shown', 'true');
  const lives = await column(ehpAt);
  expect(lives.length).toBeGreaterThan(0);
  expect(lives).toEqual([...lives].sort((left, right) => right - left));
  /* A search, not a re-sort: its best E.HP is at least the best the SPD table held. */
  expect(lives[0]).toBeGreaterThanOrEqual(Math.max(...bySpeed));
  await page.screenshot({ path: testInfo.outputPath('optimization-reranked.png'), fullPage: true });

  /* The calculation's own changes never reach the profile. */
  const stored = await storedPreferences(page);
  /* A fresh workspace writes nothing until a choice is saved, so no document at all passes too. */
  expect(Object.values((stored?.monsterPreferences ?? {}) as Record<string, Record<string, unknown>>)
    .some((profiles) => profiles['11'] !== undefined)).toBe(false);

  /* The page's settings are the user's and are kept; changing one says the table is stale. */
  const settings = page.getByRole('complementary', { name: 'Settings' });
  /* The held roll answers only Owned only; Theoretical shows Settings' credit instead. */
  const rollSelect = settings.getByLabel('Gems: roll');
  await expect(rollSelect).toBeDisabled();
  await expect(settings.getByLabel('Gems: theoretical item')).toHaveText('Legend · Average');
  const settingsBefore = await box(settings);
  const findBefore = await box(page.getByRole('button', { name: 'Calculate', exact: true }));
  const rowsBefore = await table.getByRole('row').count();
  await page.screenshot({ path: testInfo.outputPath('optimization-before-stale.png') });
  await expect(settings.getByLabel('Allow changing a gemmed stat')).toBeDisabled();
  const speedGem = settings.getByLabel('Can gem away speed');
  await expect(speedGem).not.toBeChecked();
  await expect(speedGem).toBeDisabled();
  await settings.getByRole('radio', { name: 'Theoretical' }).first().check();
  await expect(rollSelect).toBeDisabled();
  await expect(settings.getByLabel('Gems: theoretical item')).toHaveClass(/\bactive\b/);
  await expect(settings.getByLabel('Allow changing a gemmed stat')).toBeEnabled();
  await expect(speedGem).toBeEnabled();
  await expect(speedGem).not.toBeChecked();
  const itemControls = await box(settings.locator('.rune-optimization-items'));
  await speedGem.check();
  expect(await box(settings.locator('.rune-optimization-items'))).toEqual(itemControls);
  await expect.poll(async () => ((await storedPreferences(page))?.runeOptimization as Record<string, unknown>)?.allowGemSpeedRemoval).toBe(true);
  expect(await box(settings)).toEqual(settingsBefore);
  /* Settings are part of the question: the table leaves the page and the notice beside
     Calculate says why, appearing without moving the button (`AGENTS.md` §5). */
  await expect(page.getByText('Something changed since the last calculation.', { exact: false })).toBeVisible();
  expect(await box(page.getByRole('button', { name: 'Calculate', exact: true }))).toEqual(findBefore);
  await expect(table).toBeHidden();
  expect(rowsBefore).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('optimization-stale.png') });
  await expect.poll(async () => ((await storedPreferences(page))?.runeOptimization as Record<string, unknown>)?.gems).toBe('theoretical');
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  const reloadedSettings = page.getByRole('complementary', { name: 'Settings' });
  await expect(reloadedSettings.getByRole('radio', { name: 'Theoretical' }).first()).toBeChecked();
  await expect(reloadedSettings.getByLabel('Can gem away speed')).toBeChecked();
});

test('Optimize from a build monster returns to a fresh search for that copy', async ({ page }) => {
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const build = page.getByRole('dialog', { name: 'Build 1' });
  await build.locator('.rune-build-centre').getByRole('button').click();
  const monster = page.getByRole('dialog').filter({ has: page.locator('#monster-overlay-title') });
  await monster.getByRole('button', { name: /^Save and optimize runes for / }).click();
  await expect(monster).toBeHidden();
  await expect(build).toBeHidden();
  await expect(page.getByLabel('Monster', { exact: true })).toHaveValue('11');
  /* Fresh means the profile again, and it names no figure: the one chosen for the
     last search is gone, so there is nothing to find until one is chosen. */
  await expect(page.getByLabel('Rank by', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeDisabled();
  await rankUnranked(page);
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeEnabled();
});

test('an Ancient rune carries its A at the right edge of a build card', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  const game = JSON.parse(readFileSync(account, 'utf8')) as {
    runes: Array<{ class: number }>;
    unit_list: Array<{ runes: Array<{ class: number }> }>;
  };
  for (const rune of game.runes) rune.class = 16;
  for (const monster of game.unit_list) for (const rune of monster.runes) rune.class = 16;
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'ancient-account.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game)),
  });
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const cards = page.getByRole('dialog', { name: 'Build 1' }).locator('.rune-build-card');
  await expect(cards).toHaveCount(6);
  for (const card of await cards.all()) {
    const mark = card.getByRole('img', { name: 'Ancient' });
    await expect(mark).toBeVisible();
    const cardBox = await card.boundingBox();
    const markBox = await mark.boundingBox();
    expect(markBox!.x + markBox!.width).toBeGreaterThan(cardBox!.x + cardBox!.width - 40);
  }
  await page.screenshot({ path: testInfo.outputPath('optimization-ancient-build.png') });
});

test('an open build follows the runes as the player works on them', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  /* Keep one physical Slot 4 choice so ranking other slots cannot change the rune this sync exercises. */
  type GameRune = { rune_id: number; slot_no: number; sec_eff: number[][] };
  const game = JSON.parse(readFileSync(account, 'utf8')) as {
    runes: GameRune[]; unit_list: Array<{ runes: GameRune[] }>;
  };
  game.runes = game.runes.filter((rune) => rune.slot_no !== 4 || rune.rune_id === 5037);
  for (const unit of game.unit_list) unit.runes = unit.runes.filter((rune) => rune.slot_no !== 4);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'rune-optimization-account.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game)),
  });
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const settings = page.getByRole('complementary', { name: 'Settings' });
  await settings.getByRole('radio', { name: 'Theoretical' }).nth(0).check();
  await settings.getByRole('radio', { name: 'Theoretical' }).nth(1).check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Build 1' });
  /* The build preserves rune 5037's useful ATK, replacing RES with SPD and grinding it. */
  const slot4 = detail.getByRole('region', { name: 'Slot 4 modifications' });
  await expect(slot4.getByText('Enchanted Gem')).toBeVisible();
  await expect(slot4.getByText('Grindstone')).toBeVisible();
  await expect(slot4.locator('[data-kind="gem"]')).toContainText(/Resistance\s*\+4%/);
  const rowBefore = await table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show build 1', exact: true }) }).innerText();

  /* The player gems the line in the game, rolls SPD +5 rather than the +9 the search
     assumed (Settings' average Legend Gem, rounded up), and the sync brings it back
     while the overlay is still open. */
  const rune = game.runes.find((entry) => entry.rune_id === 5037);
  if (!rune) throw new Error('the fixture no longer holds rune 5037');
  const replaced = rune.sec_eff.findIndex(([statId]) => statId === 11);
  if (replaced < 0) throw new Error('the fixture no longer holds the RES line');
  rune.sec_eff[replaced] = [8, 5, 1, 0];
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'rune-optimization-account.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game)),
  });
  await page.getByRole('button', { name: 'Replace data' }).click();

  /* The overlay stays, the Gem is done at what it rolled, the stone is still to come. */
  await expect(slot4.getByText('Enchanted Gem')).toHaveCount(0);
  await expect(slot4.getByText('Grindstone')).toBeVisible();
  await expect(detail.getByRole('listitem', { name: 'Slot 4', exact: true }).getByText('+5', { exact: true })).toBeVisible();
  await expect(detail).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-build-followed.png') });
  await page.keyboard.press('Escape');

  /* The table is still there, the status line still only reports the search, and the build's figures follow the roll. */
  await expect(page.getByRole('status').filter({ hasText: 'builds checked' })).not.toContainText('changed since');
  const rowAfter = await table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show build 1', exact: true }) }).innerText();
  expect(rowAfter).not.toEqual(rowBefore);
  await expect(page.getByText('You should rebuild.', { exact: false })).toBeHidden();
});

test('an open build names the rune a lock or a sale has taken from it, and keeps its row', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  /* 11 is off Scenario's empty list, so it borrows 12's runes only when included. */
  await page.getByRole('checkbox', { name: 'Include runes already engraved in Scenario', exact: true }).check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();

  /* The first build that takes a rune off the other monster. */
  const rows = await table.getByRole('button', { name: /^Show build \d+$/ }).count();
  let chosen = 0;
  let card = page.locator('.rune-build-card').first();
  for (let build = 1; build <= rows && chosen === 0; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    const borrowed = page.getByRole('dialog', { name: `Build ${build}` }).getByRole('listitem')
      .filter({ has: page.locator('.rune-build-card-where-value .monster-link') });
    if (await borrowed.count() > 0) { chosen = build; card = borrowed.first(); break; }
    await page.keyboard.press('Escape');
  }
  expect(chosen, 'no build borrows a rune from the other monster').toBeGreaterThan(0);
  const detail = page.getByRole('dialog', { name: `Build ${chosen}` });
  const slot = (await card.getAttribute('aria-label')) ?? '';
  const row = table.getByRole('row').filter({ has: page.getByRole('button', { name: `Show build ${chosen}`, exact: true }) });
  const rowBox = await box(row);
  await page.screenshot({ path: testInfo.outputPath('optimization-before-lock.png') });

  /* The player locks that rune to the monster it is on, from its own overlay. */
  await card.getByRole('button', { name: new RegExp(`^${slot} `) }).click();
  const runeDialog = page.getByRole('dialog').filter({ has: page.getByRole('checkbox', { name: 'Lock', exact: true }) });
  await runeDialog.getByLabel('Lock', { exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(runeDialog).toBeHidden();

  /* The build stays open and says which rune is in its way; the table keeps the row
     where it was, dimmed and marked. The status line stays a report of the search:
     the row already says what changed. */
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('region', { name: `${slot} modifications` })).toContainText('Locked to');
  await expect(card).toContainText('Locked to');
  await page.screenshot({ path: testInfo.outputPath('optimization-after-lock.png') });
  await page.keyboard.press('Escape');
  await expect(row.getByRole('img', { name: new RegExp(`${slot}: Locked to`) })).toBeVisible();
  await expect(row).toHaveAttribute('data-stale', 'true');
  expect(await box(row)).toEqual(rowBox);
  await expect(page.getByRole('status').filter({ hasText: 'builds checked' })).not.toContainText('changed since');
  await expect(page.getByText('You should rebuild.', { exact: false })).toBeHidden();

  /* Then the rune is sold: the row has no figures left to show, and says why. */
  /* The lock lives with the import, by scope, monster and rune. */
  const runeId = await page.evaluate(async () => new Promise<string>((resolve) => {
    const request = indexedDB.open('jaswa-local', 1);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('workspace', 'readonly').objectStore('workspace').get('imported-game');
      read.onsuccess = () => {
        const locks = (read.result.runeLocks ?? {}) as Record<string, Record<string, Record<string, string>>>;
        resolve(Object.keys(Object.values(locks.scenario ?? {})[0] ?? {})[0]);
        db.close();
      };
    };
  }));
  const game = JSON.parse(readFileSync(account, 'utf8')) as {
    runes: Array<{ rune_id: number }>; unit_list: Array<{ runes: Array<{ rune_id: number }> }>;
  };
  game.runes = game.runes.filter((entry) => String(entry.rune_id) !== runeId);
  for (const unit of game.unit_list) unit.runes = unit.runes.filter((entry) => String(entry.rune_id) !== runeId);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'rune-optimization-account.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game)),
  });
  await page.getByRole('button', { name: 'Replace data' }).click();
  await expect(row.getByRole('img', { name: new RegExp(`${slot}: Rune missing from account`) })).toBeVisible();
  await expect(row.getByRole('cell', { name: '—', exact: true })).toHaveCount(11);
  await page.screenshot({ path: testInfo.outputPath('optimization-after-sale.png') });
});

/* The import's locks as stored, by scope, monster and rune. */
const storedLocks = (page: Page) => page.evaluate(async () => new Promise<unknown>((resolve) => {
  const request = indexedDB.open('jaswa-local', 1);
  request.onsuccess = () => {
    const db = request.result;
    const read = db.transaction('workspace', 'readonly').objectStore('workspace').get('imported-game');
    read.onsuccess = () => { resolve(read.result.runeLocks); db.close(); };
  };
}));

test('an own-preset lock saves its placement and lock together, including after an aborted write', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await page.evaluate(async () => {
    const storagePath = '/app/platform/browser-storage.ts', importsPath = '/app/domain/profiles/preference-defaults.ts';
    const { savePreferences } = await import(storagePath);
    const { blankPreferences } = await import(importsPath);
    await savePreferences({ ...blankPreferences(), hardwareAcceleration: false,
      presets: [{ id: 'own-atomic', name: 'Atomic team', content: null, members: ['11'], leaderUnitId: null, gear: null }] });
  });
  await page.reload();
  await openOptimization(page);
  await page.getByLabel('Preset', { exact: true }).selectOption('own-atomic');
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const rows = await page.getByRole('table', { name: 'Rune builds' }).getByRole('button', { name: /^Show build \d+$/ }).count();
  let chosen = 0;
  for (let build = 1; build <= rows && chosen === 0; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    if (await page.getByRole('dialog', { name: `Build ${build}` }).getByRole('button', { name: 'Engrave and lock', exact: true }).count()) chosen = build;
    else await page.keyboard.press('Escape');
  }
  expect(chosen, 'no build offers an unengraved rune to lock').toBeGreaterThan(0);
  const dialog = page.getByRole('dialog', { name: `Build ${chosen}` });
  const candidate = dialog.getByRole('button', { name: 'Engrave and lock', exact: true }).first();
  const slot = await candidate.locator('xpath=ancestor::li[contains(@class,"rune-build-card")]').getAttribute('aria-label');
  expect(slot).toBeTruthy();
  const card = dialog.getByRole('listitem', { name: slot!, exact: true });
  const lock = card.getByRole('button', { name: 'Engrave and lock', exact: true });
  const cardBefore = await box(card);
  await page.screenshot({ path: testInfo.outputPath('own-lock-before.png') });
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    (window as unknown as { restorePut: () => void }).restorePut = () => { IDBObjectStore.prototype.put = original; };
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'preference-commit') throw new Error('Injected paired write failure');
      return original.call(this, value, key);
    };
  });
  await lock.click();
  await expect(page.getByRole('status', { name: 'Preferences storage' })).toContainText('Injected paired write failure');
  await expect(lock).toHaveAttribute('aria-pressed', 'false');
  expect(await storedLocks(page)).toBeUndefined();
  expect(await box(card)).toEqual(cardBefore);
  await page.evaluate(() => (window as unknown as { restorePut: () => void }).restorePut());
  await lock.click();
  const locked = card.getByRole('button', { name: 'Lock', exact: true });
  await expect(locked).toHaveAttribute('aria-pressed', 'true');
  expect(await box(card)).toEqual(cardBefore);
  await page.screenshot({ path: testInfo.outputPath('own-lock-after.png') });
  const verifyPair = async (expected: 'locked' | 'excluded') => {
    const locks = await storedLocks(page) as Record<string, Record<string, Record<string, string>>>;
    const rune = Object.keys(locks['own-atomic']['11']).find((id) => locks['own-atomic']['11'][id] === expected);
    expect(rune).toBeTruthy();
    const stored = await storedPreferences(page) as { presets: Array<{ id: string; gear: Record<string, { runeIds: string[] }> }> };
    const runeIds = stored.presets.find((preset) => preset.id === 'own-atomic')?.gear['11'].runeIds;
    if (expected === 'locked') expect(runeIds).toContain(rune);
    else expect(runeIds).not.toContain(rune);
  };
  await verifyPair('locked');
  /* Hold the database transaction open so a real preference click lands while
     the paired write is pending, then release it and inspect both records. */
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('jaswa-local', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('workspace', 'readwrite');
      const store = transaction.objectStore('workspace');
      let released = false;
      (window as unknown as { releasePairedBlocker: () => void }).releasePairedBlocker = () => { released = true; };
      transaction.oncomplete = () => db.close();
      const keepAlive = () => {
        if (released) return;
        const request = store.get('preferences');
        request.onsuccess = keepAlive;
      };
      keepAlive();
      resolve();
    };
  }));
  await card.getByRole('button', { name: 'Remove and exclude', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}').__jaswaPendingCommit))).toBe(true);
  await page.keyboard.press('Escape');
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click();
  await openSettingsBar(page, 'General');
  await page.locator('input[name="number-format"][value="american"]').check();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}')
    .__jaswaPendingCommit?.after?.general?.numberFormat)).toBe('american');
  await page.evaluate(() => (window as unknown as { releasePairedBlocker: () => void }).releasePairedBlocker());
  await expect.poll(() => page.evaluate(() => Boolean(JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}').__jaswaPendingCommit))).toBe(false);
  await verifyPair('excluded');
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await expect(page.locator('input[name="number-format"][value="american"]')).toBeChecked();
  await verifyPair('excluded');
});

test('Lock and Exclude on a build card bind one rune to this monster, move nothing, and last until the next import', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  /* 11 is off Scenario's empty list, so it borrows 12's runes only when included. */
  await page.getByRole('checkbox', { name: 'Include runes already engraved in Scenario', exact: true }).check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();

  /* A build that takes a rune off the other monster, so the lock has to engrave it. */
  const rows = await page.getByRole('table', { name: 'Rune builds' }).getByRole('button', { name: /^Show build \d+$/ }).count();
  let chosen = 0;
  let card = page.locator('.rune-build-card').first();
  for (let build = 1; build <= rows && chosen === 0; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    const borrowed = page.getByRole('dialog', { name: `Build ${build}` }).getByRole('listitem')
      .filter({ has: page.locator('.rune-build-card-where-value .monster-link') });
    if (await borrowed.count() > 0) { chosen = build; card = borrowed.first(); break; }
    await page.keyboard.press('Escape');
  }
  expect(chosen, 'no build borrows a rune from the other monster').toBeGreaterThan(0);
  const detail = page.getByRole('dialog', { name: `Build ${chosen}` });
  /* Each card held by its slot: what found it changes when its rune moves. */
  const slot = (await card.getAttribute('aria-label')) ?? '';
  card = detail.getByRole('listitem', { name: slot, exact: true });
  /* A card whose rune this monster already carries. */
  const carried = detail.locator('.rune-build-card')
    .filter({ has: page.locator('.rune-build-card-where-value').getByText('This monster', { exact: true }) }).first();
  await expect(carried, 'the build keeps none of the monster\'s own runes').toHaveCount(1);
  const otherSlot = (await carried.getAttribute('aria-label')) ?? '';
  const other = detail.getByRole('listitem', { name: otherSlot, exact: true });
  const lockOf = (of: Locator) => of.locator('.rune-build-card-locks button').nth(0);
  const excludeOf = (of: Locator) => of.locator('.rune-build-card-locks button').nth(1);
  const cards = detail.locator('.rune-build-card');
  const choices = detail.locator('.rune-build-card-locks button');
  const boxes = async () => Promise.all([...await cards.all(), ...await choices.all()].map(box));
  /* Every box stands inside its card's border, whatever the card holds. */
  const spilling = () => cards.evaluateAll((list) => list.filter((card) => {
    const edge = card.getBoundingClientRect();
    return [...card.querySelectorAll('.rune-build-card-locks button')].some((button) => {
      const inner = button.getBoundingClientRect();
      return inner.bottom > edge.bottom - 1 || inner.right > edge.right - 1;
    });
  }).length);
  expect(await spilling()).toBe(0);

  /* Nothing chosen: every box is there, none pressed. */
  await expect(choices).toHaveCount(12);
  for (const choice of await choices.all()) await expect(choice).toHaveAttribute('aria-pressed', 'false');
  const before = await boxes();
  const engraveAction = detail.getByRole('button', { name: 'Engrave on monster' });
  const engraveActionBox = await box(engraveAction);
  await expect(engraveAction).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('build-locks-empty.png') });

  /* Each box names the move it makes: a rune on another monster is engraved to be
     locked, one this monster carries is taken off to be excluded. */
  await expect(lockOf(card)).toHaveAccessibleName('Engrave and lock');
  await expect(excludeOf(card)).toHaveAccessibleName('Exclude');
  await expect(lockOf(other)).toHaveAccessibleName('Lock');
  await expect(excludeOf(other)).toHaveAccessibleName('Remove and exclude');

  /* Engrave and lock: the rune comes here and is locked, the box now says Lock, and nothing in the circle moves. */
  await lockOf(card).click();
  await expect(lockOf(card)).toHaveAttribute('aria-pressed', 'true');
  await expect(lockOf(card)).toHaveAccessibleName('Lock');
  await expect(card.locator('.rune-build-card-where-value').first()).toHaveText('This monster');
  await expect(detail.getByRole('region', { name: `${slot} modifications` })).toContainText('Locked, used as engraved');
  expect(await boxes()).toEqual(before);

  /* Remove and exclude: the rune leaves this monster and is out of its builds, and this build says so. */
  await excludeOf(other).click();
  await expect(excludeOf(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(excludeOf(other)).toHaveAccessibleName('Exclude');
  await expect(lockOf(other)).toHaveAccessibleName('Engrave and lock');
  await expect(other.locator('.rune-build-card-where-value').first()).toHaveText('Inventory');
  await expect(detail.getByRole('region', { name: `${otherSlot} modifications` })).toContainText('Rune excluded from this monster');
  await expect(engraveAction).toBeDisabled();
  await expect(engraveAction).toHaveAttribute('title', 'A rune or set in this build no longer fits the current settings.');
  expect(await box(engraveAction)).toEqual(engraveActionBox);
  expect(await boxes()).toEqual(before);
  expect(await spilling()).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('build-unfollowable.png') });
  await page.screenshot({ path: testInfo.outputPath('build-locks-full.png') });

  /* Lock and Exclude are one choice: locking the excluded rune replaces the exclusion; pressing it again takes the lock off and leaves the rune engraved. */
  await lockOf(other).click();
  await expect(lockOf(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(excludeOf(other)).toHaveAttribute('aria-pressed', 'false');
  await lockOf(other).click();
  await expect(lockOf(other)).toHaveAttribute('aria-pressed', 'false');
  await expect(lockOf(other)).toHaveAccessibleName('Lock');
  await excludeOf(other).click();
  await expect(excludeOf(other)).toHaveAttribute('aria-pressed', 'true');

  /* Searched again, every build takes the locked rune as its slot's answer. */
  await page.keyboard.press('Escape');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const total = await page.getByRole('table', { name: 'Rune builds' }).getByRole('button', { name: /^Show build \d+$/ }).count();
  for (let build = 1; build <= total; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    const shown = page.getByRole('dialog', { name: `Build ${build}` });
    const locked = lockOf(shown.getByRole('listitem', { name: slot, exact: true }));
    await expect(locked).toHaveAttribute('aria-pressed', 'true');
    await expect(locked).toHaveAccessibleName('Lock');
    await expect(excludeOf(shown.getByRole('listitem', { name: otherSlot, exact: true }))).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
  }

  /* The choices are stored with the import and reload with it; a new import is the game's word, and has none. */
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  expect(await storedLocks(page)).toBeTruthy();
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await page.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expect.poll(() => storedLocks(page)).toBeUndefined();
});

test('while JASWA is synchronized with the game, Lock and Exclude still bind the search and move nothing', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.route((url) => url.origin === 'http://127.0.0.1:37654' && (url.pathname === '/health' || url.pathname === '/profile'), (route) => route.fulfill({ status: 503, body: '' }));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.evaluate(() => {
    const preferences = JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}');
    localStorage.setItem('jaswa-preferences', JSON.stringify({ ...preferences, importRoute: 'direct', directImportMode: 'live',
      updatedAt: new Date(Date.now() + 1000).toISOString() }));
  });
  await page.reload();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  /* 11 is off Scenario's empty list, so it borrows 12's runes only when included. */
  await page.getByRole('checkbox', { name: 'Include runes already engraved in Scenario', exact: true }).check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();

  /* A build with a rune from the other monster and one this monster carries. */
  const rows = await page.getByRole('table', { name: 'Rune builds' }).getByRole('button', { name: /^Show build \d+$/ }).count();
  let chosen = 0;
  for (let build = 1; build <= rows && chosen === 0; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    const shown = page.getByRole('dialog', { name: `Build ${build}` });
    const borrowed = await shown.getByRole('listitem').filter({ has: page.locator('.rune-build-card-where-value .monster-link') }).count();
    const kept = await shown.locator('.rune-build-card')
      .filter({ has: page.locator('.rune-build-card-where-value').getByText('This monster', { exact: true }) }).count();
    if (borrowed > 0 && kept > 0) { chosen = build; break; }
    await page.keyboard.press('Escape');
  }
  expect(chosen, 'no build both borrows a rune and keeps one').toBeGreaterThan(0);
  const detail = page.getByRole('dialog', { name: `Build ${chosen}` });
  const borrowedSlot = await detail.getByRole('listitem')
    .filter({ has: page.locator('.rune-build-card-where-value .monster-link') }).first().getAttribute('aria-label') ?? '';
  const keptSlot = await detail.locator('.rune-build-card')
    .filter({ has: page.locator('.rune-build-card-where-value').getByText('This monster', { exact: true }) }).first().getAttribute('aria-label') ?? '';
  const borrowed = detail.getByRole('listitem', { name: borrowedSlot, exact: true });
  const kept = detail.getByRole('listitem', { name: keptSlot, exact: true });
  const lockOf = (of: Locator) => of.locator('.rune-build-card-locks button').nth(0);
  const excludeOf = (of: Locator) => of.locator('.rune-build-card-locks button').nth(1);
  const cards = detail.locator('.rune-build-card');
  const choices = detail.locator('.rune-build-card-locks button');
  const boxes = async () => Promise.all([...await cards.all(), ...await choices.all()].map(box));
  const before = await boxes();
  await page.screenshot({ path: testInfo.outputPath('live-locks-empty.png') });

  /* Only bringing a rune here is off; every other choice stands, worded without a move. */
  const reason = 'Always synchronized is on, so this comes from the game.';
  await expect(lockOf(borrowed)).toBeDisabled();
  await expect(lockOf(borrowed)).toHaveAttribute('title', reason);
  await expect(lockOf(borrowed)).toHaveAccessibleName('Engrave and lock');
  await expect(excludeOf(borrowed)).toBeEnabled();
  await expect(lockOf(kept)).toBeEnabled();
  await expect(lockOf(kept)).toHaveAccessibleName('Lock');
  await expect(excludeOf(kept)).toBeEnabled();
  await expect(excludeOf(kept)).toHaveAccessibleName('Exclude');

  /* Excluding the carried rune leaves it where the game has it, and nothing moves. */
  await excludeOf(kept).click();
  await expect(excludeOf(kept)).toHaveAttribute('aria-pressed', 'true');
  await expect(kept.locator('.rune-build-card-where-value').first()).toHaveText('This monster');
  await expect(detail.getByRole('region', { name: `${keptSlot} modifications` })).toContainText('Rune excluded from this monster');
  await excludeOf(borrowed).click();
  await expect(excludeOf(borrowed)).toHaveAttribute('aria-pressed', 'true');
  expect(await boxes()).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('live-locks-full.png') });
  expect(await storedLocks(page)).toBeTruthy();

  /* Searched again, no build uses either rune in its slot. */
  await page.keyboard.press('Escape');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const total = await page.getByRole('table', { name: 'Rune builds' }).getByRole('button', { name: /^Show build \d+$/ }).count();
  for (let build = 1; build <= total; build += 1) {
    await page.getByRole('button', { name: `Show build ${build}`, exact: true }).click();
    const shown = page.getByRole('dialog', { name: `Build ${build}` });
    for (const slot of [keptSlot, borrowedSlot]) {
      await expect(excludeOf(shown.getByRole('listitem', { name: slot, exact: true }))).toHaveAttribute('aria-pressed', 'false');
    }
    await page.keyboard.press('Escape');
  }
});

test('the profile and optimizer share fight modifiers and keep their controls steady', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await freshWorkspace(page);
  await openOptimization(page);
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  await expect(requirements).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('optimizer-no-import.png') });
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const settings = requirements.getByRole('group', { name: 'Settings', exact: true });
  await expect(settings.getByRole('checkbox')).toHaveCount(4);
  await expect(settings.getByRole('checkbox', { name: 'Allow broken sets' })).toBeVisible();
  await expect(settings.getByRole('checkbox', { name: 'Allow Intangible runes' })).toBeVisible();
  const atkBonus = (scope: Locator) => scope.getByRole('spinbutton', { name: 'Custom ATK bonus (%)' });
  await expect(atkBonus(requirements)).toHaveValue('');
  await requirements.screenshot({ path: testInfo.outputPath('optimizer-no-modifiers.png') });
  await page.getByRole('button', { name: 'Open profile' }).click();
  const dialog = page.getByRole('dialog');
  await expect(atkBonus(dialog)).toHaveValue('');
  const controlBoxes = (scope: Locator) => scope.locator('.combat-buffs input, .combat-bonus-fields input, .stat-range-fields, .overlay-gear')
    .evaluateAll((elements) => elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }));
  const profileBefore = await controlBoxes(dialog);
  await dialog.screenshot({ path: testInfo.outputPath('overlay-no-modifiers.png') });
  for (const buff of await dialog.getByRole('group', { name: 'Buffs' }).getByRole('checkbox').all()) await buff.check();
  for (const bonus of await dialog.getByRole('group', { name: 'Custom bonuses' }).getByRole('spinbutton').all()) await bonus.fill('100');
  await dialog.screenshot({ path: testInfo.outputPath('overlay-all-modifiers.png') });
  expect(await controlBoxes(dialog)).toEqual(profileBefore);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  const currentStats = requirements.locator('.stat-range .overlay-stat-current');
  await expect(currentStats.locator('[title*="ATK buff"]')).toContainText(/\(\+/);
  await expect(currentStats.locator('[title*="CRI Rate buff"]')).toContainText(/\(\+/);
  /* A buff leaves the fight's figure in tenths; what is read is the whole point.
     A separator followed by fewer than three digits is a decimal, not thousands. */
  const fraction = /[.,]\d{1,2}(?!\d)/;
  for (const text of await currentStats.locator('[aria-hidden="true"]').allTextContents()) expect(text).not.toMatch(fraction);
  await expect(atkBonus(requirements)).toHaveValue('100');
  await requirements.screenshot({ path: testInfo.outputPath('optimizer-all-modifiers.png') });

  await settings.getByRole('checkbox', { name: 'Allow broken sets' }).check();
  await page.getByLabel('Rank by').selectOption('dmg');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  for (const text of await table.locator('tbody td').allTextContents()) expect(text).not.toMatch(fraction);
  const optimizerBefore = await controlBoxes(requirements);
  await atkBonus(requirements).fill('');
  await expect(table).toBeHidden();
  await expect(page.locator('.rune-optimization-stale')).toHaveAttribute('data-shown', 'true');
  expect(await controlBoxes(requirements)).toEqual(optimizerBefore);
  await atkBonus(requirements).fill('100');
  await expect(table).toBeVisible();
  await atkBonus(requirements).fill('0');
  await page.reload();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await expect(atkBonus(requirements)).toHaveValue('100');
  await expect(requirements.getByRole('checkbox', { name: 'SPD buff' })).toBeChecked();
});

test('a monster that always crits is counted at a certain crit and shows its own CRI Rate', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const targets = page.getByRole('group', { name: 'Stats', exact: true });
  const before = await targets.innerText();

  await page.getByRole('button', { name: 'Open profile' }).click();
  const profile = page.getByRole('dialog').filter({ has: page.getByLabel('Always crits') });
  const toggle = profile.getByLabel('Always crits');
  await expect(toggle).not.toBeChecked();
  const stats = profile.locator('.stat-ranges');
  const statsBefore = await box(stats);
  await page.screenshot({ path: testInfo.outputPath('always-crits-off.png') });
  await toggle.check();
  /* The choice moves nothing beside it: the addition's place was already kept. */
  expect(await box(stats)).toEqual(statsBefore);
  await expect(profile.getByTitle('Always crits: at least 100%.', { exact: true })).toHaveText(/→ 100/);
  await expect(profile.getByLabel('CtR%: at least')).toBeDisabled();
  await expect(profile.getByLabel('CtR%: at most')).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('always-crits-on.png') });
  await profile.getByRole('button', { name: 'Save changes' }).click();
  await expect(profile).toBeHidden();

  /* The panel's CRI Rate reads the same, lifted to 100 after it; DMG is now
     counted with every hit a crit. */
  await expect(targets.getByTitle('Always crits: at least 100%.', { exact: true })).toHaveText(/→ 100/);
  await expect(targets.getByLabel('CtR%: at least')).toBeDisabled();
  const after = await targets.innerText();
  const figure = (text: string, at: number) => text.split('\n').map((line) => line.trim()).filter((line) => /^[\d.,]+$/.test(line))[at];
  expect(figure(after, 4)).toEqual(figure(before, 4));
  expect(Number(figure(after, 8).replace(/\D/g, ''))).toBeGreaterThan(Number(figure(before, 8).replace(/\D/g, '')));

  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table.getByRole('row')).not.toHaveCount(1);
  /* The addition stays above, by the field; the table reads totals only. */
  await expect(table.getByTitle(/Always crits/)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('always-crits-table.png'), fullPage: true });
});

test('a CRI Rate range names the CRI Rate the copy fights at, crit lead included', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const stats = page.getByRole('group', { name: 'Stats', exact: true });
  const rate = stats.locator('.stat-range[data-figure="criRate"]');
  const before = await box(rate);
  const shown = await rate.locator('.overlay-stat-current').innerText();
  await page.screenshot({ path: testInfo.outputPath('raw-crit-range-empty.png') });
  await page.getByRole('button', { name: 'Open profile' }).click();
  const profile = page.getByRole('dialog').filter({ has: page.getByRole('spinbutton', { name: 'CRI Rate, in percent' }) });
  await profile.getByRole('spinbutton', { name: 'CRI Rate, in percent' }).fill('33');
  await profile.getByRole('button', { name: 'Save changes' }).click();
  await rate.getByRole('spinbutton', { name: 'CtR%: at least' }).fill('67');
  await rate.getByRole('spinbutton', { name: 'CtR%: at most' }).fill('69');
  await expect(rate.getByTitle('Crit lead +33%.', { exact: true })).toHaveText(/\(\+33\)/);
  expect(await rate.locator('.overlay-stat-current').evaluate((node) => node.firstChild?.textContent)).toEqual(shown.split('\n')[0].trim());
  expect(await box(rate)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('raw-crit-range-filled.png') });
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table).toBeVisible();
  const rows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  /* The range is met by the CRI Rate the copy fights at, which the column shows,
     and DMG is dealt at it. */
  expect(await rows.count()).toBeGreaterThan(0);
  const figure = async (row: Locator, at: number) => Number((await row.getByRole('cell').nth(at).innerText()).replace(/\D/g, ''));
  for (const row of await rows.all()) {
    const fought = await figure(row, 7);
    expect(fought).toBeGreaterThanOrEqual(67);
    expect(fought).toBeLessThanOrEqual(69);
    expect(await figure(row, 11)).toBe(Math.floor(await figure(row, 4) * (1 + Math.min(100, fought) / 100 * await figure(row, 8) / 100)));
  }
  await page.screenshot({ path: testInfo.outputPath('raw-crit-range-results.png'), fullPage: true });
});
test('a target nothing can reach is answered with an empty table that says why', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByLabel('Spd: at least').fill('999');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByText('No build meets every requirement.', { exact: false })).toBeVisible();
  /* The current build is still there to read against. */
  await expect(page.getByRole('table', { name: 'Rune builds' }).getByRole('row', { name: /^Now/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-unreachable.png'), fullPage: true });
});

test('the page wears the house panels, and its controls say what they do', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);

  /* Nothing chosen: the profile cannot be opened and there is nothing to find, but
     every control is already in its place. */
  const openProfile = page.getByRole('button', { name: 'Open profile' });
  const find = page.getByRole('button', { name: 'Calculate', exact: true });
  const clearResults = page.getByRole('button', { name: 'Clear results', exact: true });
  await expect(openProfile).toBeDisabled();
  await expect(find).toBeDisabled();
  await expect(clearResults).toBeDisabled();
  const rank = page.getByLabel('Rank by', { exact: true });
  await expect(rank).toBeDisabled();
  await expect(page.locator('.rune-optimization-monster-select .monster-portrait-silhouette')).toBeVisible();
  const rankBefore = await box(rank);
  const before = { profile: await box(openProfile), find: await box(find), clear: await box(clearResults) };
  await page.screenshot({ path: testInfo.outputPath('optimization-layout-empty.png'), fullPage: true });

  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await expect(openProfile).toBeEnabled();
  await expect(page.locator('.rune-optimization-monster-select .monster-portrait-silhouette')).toHaveCount(0);
  await expect(rank).toBeEnabled();
  expect(await box(rank)).toEqual(rankBefore);
  const counts = await box(page.getByRole('radiogroup', { name: 'Builds listed', exact: true }));
  expect(rankBefore.x).toBeGreaterThan(counts.x + counts.width);
  /* Both settings are named above their controls, on one line. */
  const countLabel = await box(page.locator('#rune-optimization-count-label'));
  const rankLabel = await box(page.locator('label[for="rune-optimization-rank"]'));
  expect(rankLabel.y).toBe(countLabel.y);
  expect(counts.y).toBeGreaterThan(countLabel.y + countLabel.height - 1);
  /* Nothing names a figure for the user: until one is chosen there is no order,
     so there is nothing to find, and the hover says why. */
  await expect(rank).toHaveValue('');
  await expect(find).toBeDisabled();
  await expect(page.locator('.calculation-actions-calculate')).toHaveAttribute('title', /Rank by/);
  await page.screenshot({ path: testInfo.outputPath('optimization-layout-unranked.png'), fullPage: true });
  await rank.selectOption('dmg');
  await expect(find).toBeEnabled();
  await expect(page.locator('.calculation-actions-calculate')).not.toHaveAttribute('title');
  expect(await box(rank)).toEqual(rankBefore);
  /* Speed Tuning is the preset's, so Scenario offers none. */
  const speed = page.getByRole('button', { name: /^Speed tuning/ });
  await expect(speed).toBeDisabled();
  /* Under Preset, one width with it, ahead of Builds listed. Scenario is a
     page of Presets too, so Preset is there for it. */
  const presetButton = page.getByRole('button', { name: 'Preset page for Scenario' });
  await expect(presetButton).toBeEnabled();
  const speedBox = await box(speed);
  const presetBox = await box(presetButton);
  expect(Math.abs(speedBox.x - presetBox.x)).toBeLessThan(1);
  expect(Math.abs(speedBox.width - presetBox.width)).toBeLessThan(1);
  expect(speedBox.y).toBeGreaterThanOrEqual(presetBox.y + presetBox.height);
  expect(speedBox.x + speedBox.width).toBeLessThan(counts.x);
  /* Statistics sits right of Reset to profile, on Open profile's line. */
  const resetBox = await box(page.getByRole('button', { name: 'Reset to profile' }));
  const statisticsBox = await box(page.getByRole('button', { name: /^Statistics/ }));
  expect(statisticsBox.x).toBeGreaterThanOrEqual(resetBox.x + resetBox.width);
  expect(Math.abs(statisticsBox.y - resetBox.y)).toBeLessThan(1);
  expect(Math.abs(statisticsBox.height - resetBox.height)).toBeLessThan(1);
  /* The three end where the monster field ends, and none clips its words. */
  const field = await box(page.getByLabel('Monster', { exact: true }));
  expect(Math.abs(statisticsBox.x + statisticsBox.width - (field.x + field.width))).toBeLessThan(1);
  expect(await page.locator('.rune-optimization-profile-row > .button').evaluateAll((buttons) =>
    buttons.every((button) => button.scrollWidth <= button.clientWidth))).toBe(true);
  const slots = await page.locator('.rune-optimization-slot').all();
  const slotBoxes = await Promise.all(slots.map(box));
  expect(slotBoxes).toHaveLength(3);
  expect(Math.max(...slotBoxes.map((slot) => slot.width)) - Math.min(...slotBoxes.map((slot) => slot.width))).toBeLessThan(1);
  /* Choosing a monster moves none of them (`AGENTS.md` §2). */
  expect({ profile: await box(openProfile), find: await box(find), clear: await box(clearResults) }).toEqual(before);

  /* The raised ground of every other workspace, not the sunk ground of a filter strip. */
  const ground = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);
  const raised = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'panel';
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  expect(await ground('.rune-optimization-monster-panel')).toBe(raised);
  expect(await ground('.rune-optimization-requirements')).toBe(raised);
  /* Calculate is the filled button every calculating panel ends on, with Clear
     results the quiet one before it on the same line. */
  await expect(find).toHaveClass(/\bprimary\b/);
  expect(before.clear.x + before.clear.width).toBeLessThan(before.find.x);
  expect(before.clear.y + before.clear.height / 2).toBeCloseTo(before.find.y + before.find.height / 2, 0);
  /* Open profile sits under the monster, not beside it. */
  const select = await box(page.getByLabel('Monster', { exact: true }));
  expect(before.profile.y).toBeGreaterThan(select.y + select.height - 1);
  /* The preset comes first; the monster and its profile actions follow. */
  const preset = await box(page.getByLabel('Preset', { exact: true }));
  expect(preset.y + preset.height).toBeLessThan(select.y);
  await expect(page.locator('.rune-optimization-monster-select .monster-portrait')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-layout-chosen.png'), fullPage: true });

  /* Preset names a page: it leaves for Presets with the same preset open. */
  await page.getByRole('button', { name: 'Preset page for Scenario' }).click();
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Presets', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Priority', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optimization-preset-page.png'), fullPage: true });
});

test('the build menu cascades three deep, past the edge of its own line, without moving', async ({ page }, testInfo) => {
  /* Narrow enough that the builds line ends well before the third column would. */
  await page.setViewportSize({ width: 1280, height: 900 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');

  const line = page.getByRole('button', { name: /^Desired rune builds/ });
  await line.click();
  const menu = page.getByRole('dialog', { name: 'Desired rune builds' });
  const column = (name: string) => menu.getByRole('list', { name, exact: true });
  /* One first column holds every set, four-sets first, each row the set's name and nothing else. */
  await expect(menu.getByRole('list')).toHaveCount(1);
  const names = await column('Sets').getByRole('button').allInnerTexts();
  expect(names).toHaveLength(22);
  expect(names.slice(0, 6)).toEqual(['Despair', 'Fatal', 'Rage', 'Swift', 'Vampire', 'Violent']);
  const first = await box(column('Sets'));
  await column('Sets').getByRole('button', { name: 'Will', exact: true }).hover();
  await column('After Will').getByRole('button', { name: 'Blade', exact: true }).hover();
  await expect(column('After Will and Blade')).toBeVisible();
  /* Every column whole, inside the window — and the first did not slide as the others opened. */
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('no viewport');
  for (const name of ['Sets', 'After Will', 'After Will and Blade']) {
    const right = await column(name).evaluate((element) => element.getBoundingClientRect().right);
    expect(right).toBeLessThanOrEqual(viewport.width);
  }
  expect(await box(column('Sets'))).toEqual(first);
  /* All twenty-two sets fit with no scrollbar. */
  expect(await column('Sets').evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('optimization-build-menu.png') });

  /* A set may be chosen in every column: three Will sets are one build. */
  await column('After Will').getByRole('button', { name: 'Will', exact: true }).hover();
  await column('After Will and Will').getByRole('button', { name: 'Will', exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(line).toHaveAttribute('aria-label', 'Desired rune builds: Will/Will/Will');

  /* A four-set and a two-set fill the six slots, so no third column opens. And a
     pointer crossing the first column on its way to the second does not swap the
     set that leads: Despair stays the lead though the path brushes past others. */
  await line.click();
  const despair = column('Sets').getByRole('button', { name: 'Despair', exact: true });
  await despair.hover();
  const target = column('After Despair').getByRole('button', { name: 'Will', exact: true });
  const to = await target.boundingBox();
  if (!to) throw new Error('no row box');
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(column('After Despair and Will')).toHaveCount(0);
  await target.click();
  await expect(line).toHaveAttribute('aria-label', 'Desired rune builds: Will/Will/Will, Despair/Will');
});

test('all stat ranges keep an exact speed endpoint and fixed controls', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await chooseGraphicsCard(page, false);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByLabel('Rank by', { exact: true }).selectOption('spd');
  await page.getByRole('slider', { name: 'Depth', exact: true }).press('End');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  await expect(requirements.locator('.stat-ranges input[type="number"]')).toHaveCount(22);
  for (const field of await requirements.locator('.stat-ranges input[type="number"]').all()) await expect(field).toHaveValue('');
  const find = page.getByRole('button', { name: 'Calculate', exact: true });
  await find.click();
  await expect(find).toBeEnabled();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const first = table.getByRole('row').filter({ has: page.getByRole('button', { name: 'Show build 1', exact: true }) });
  const cells = await first.getByRole('cell').allInnerTexts();
  const values = cells.slice(3).map((text) => Number(text.replace(/\D/g, '')));
  expect(values).toHaveLength(11);
  const before = await box(requirements);
  await page.screenshot({ path: testInfo.outputPath('intervals-empty.png'), fullPage: true });
  const ranges = requirements.locator('.stat-range');
  for (let at = 0; at < values.length; at += 1) {
    await ranges.nth(at).getByRole('spinbutton').nth(0).fill('0');
    await ranges.nth(at).getByRole('spinbutton').nth(1).fill(String(values[at]));
  }
  await page.getByLabel('Spd: at least').fill(String(values[3]));
  expect(await box(requirements)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('intervals-filled.png'), fullPage: true });
  await find.click();
  await expect(find).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const rows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  for (const row of await rows.all()) {
    const figures = (await row.getByRole('cell').allInnerTexts()).slice(3)
      .map((text) => Number(text.replace(/\D/g, '')));
    expect(figures[3]).toBe(values[3]);
    figures.forEach((value, at) => expect(value).toBeLessThanOrEqual(values[at]));
    await expect(row).not.toHaveAttribute('data-stale', 'true');
  }
  expect(await box(requirements)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('intervals-results.png'), fullPage: true });
});

test('a lone four-set, a ceiling and a reset to the profile', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  const reset = page.getByRole('button', { name: 'Reset to profile' });
  await expect(reset).toBeDisabled();

  /* `Violent` alone: four Violent runes and, with broken sets refused, a whole
     two-set beside them — whichever does most. */
  await page.getByRole('button', { name: /^Desired rune builds/ }).click();
  await page.getByRole('dialog', { name: 'Desired rune builds' }).getByRole('list', { name: 'Sets' })
    .getByRole('button', { name: 'Violent', exact: true }).click();
  await expect(page.getByLabel('Allow broken sets')).not.toBeChecked();
  await page.getByLabel('Spd: at most').fill('170');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const rows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  const headers = await table.getByRole('columnheader').allInnerTexts();
  const spdColumn = headers.findIndex((text) => text.trim() === 'SPD');
  expect(spdColumn).toBeGreaterThan(0);
  for (let at = 0; at < count; at += 1) {
    const cells = await rows.nth(at).getByRole('cell').allInnerTexts();
    expect(cells[1]).toMatch(/^Violent\/[A-Z][a-z]+\s+\([^/()]+\/[^/()]+\/[^/()]+\)$/);
    expect(Number(cells[spdColumn].replace(/\D/g, ''))).toBeLessThanOrEqual(170);
  }
  await page.screenshot({ path: testInfo.outputPath('optimization-ceiling.png'), fullPage: true });

  /* A range moved after the search is another question: the table leaves the page,
     and moving the range back shows the same builds again without a search. */
  const before = await rows.allInnerTexts();
  const stale = page.locator('.rune-optimization-stale');
  await page.getByLabel('Spd: at most').fill('169');
  await expect(table).toBeHidden();
  await expect(stale).toHaveAttribute('data-shown', 'true');
  await page.screenshot({ path: testInfo.outputPath('optimization-ceiling-lowered.png'), fullPage: true });
  await page.getByLabel('Spd: at most').fill('170');
  await expect(table).toBeVisible();
  await expect(stale).not.toHaveAttribute('data-shown', 'true');
  expect(await rows.allInnerTexts()).toEqual(before);

  /* Resetting asks first, keeps everything on the safe answer, and only then puts the profile back. */
  await expect(reset).toBeEnabled();
  await reset.click();
  const confirm = page.getByRole('dialog', { name: 'Put back what the profile says?' });
  await expect(confirm.getByRole('button', { name: 'Keep my changes' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Keep my changes' }).click();
  await expect(page.getByLabel('Spd: at most')).toHaveValue('170');
  await reset.click();
  await confirm.getByRole('button', { name: 'Reset to profile' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByLabel('Spd: at most')).toHaveValue('');
  await expect(page.getByRole('button', { name: /^Desired rune builds/ })).toHaveAttribute('aria-label', 'Desired rune builds: Any build');
  await expect(reset).toBeDisabled();
});

test('refusing broken sets after the search hides the table until it is asked again', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await expect(page.getByText('rune-optimization-account.json').first()).toBeVisible();
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByLabel('Rank by').selectOption('spd');
  const broken = page.getByLabel('Allow broken sets');
  await broken.check();
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const rows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  const count = await rows.count();
  for (let at = 0; at < count; at += 1) await expect(rows.nth(at)).not.toHaveAttribute('data-stale', 'true');
  const before = await rows.allInnerTexts();
  const panel = await box(page.locator('.rune-optimization-actions'));
  await page.screenshot({ path: testInfo.outputPath('broken-allowed.png'), fullPage: true });

  /* Refusing broken sets is another question: no search starts, the table leaves the
     page, and the notice beside Calculate takes the space it always holds. */
  await broken.uncheck();
  await expect(table).toBeHidden();
  await expect(page.locator('.rune-optimization-stale')).toHaveAttribute('data-shown', 'true');
  expect(await box(page.locator('.rune-optimization-actions'))).toEqual(panel);
  await page.screenshot({ path: testInfo.outputPath('broken-refused.png'), fullPage: true });

  /* Allowing them again shows the same builds, without a search. */
  await broken.check();
  await expect(table).toBeVisible();
  expect(await rows.allInnerTexts()).toEqual(before);
});

test('owned craft work respects a tight ceiling and leaves full requirement panels in place', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  await page.screenshot({ path: testInfo.outputPath('craft-ranges-empty.png'), fullPage: true });
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByRole('slider', { name: 'Depth', exact: true }).press('Home');
  await page.getByLabel('Rank by', { exact: true }).selectOption('dmg');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  for (const input of await requirements.locator('.stat-ranges input[type="number"]').all()) {
    await input.fill((await input.getAttribute('aria-label'))?.includes('at most') ? '1000000000' : '0');
  }
  await page.getByLabel('Spd: at most', { exact: true }).fill('170');
  const settings = page.getByRole('complementary', { name: 'Settings' });
  for (const radio of await settings.getByRole('radio', { name: 'Owned only', exact: true }).all()) await radio.check();
  const panel = page.locator('.rune-optimization-monster-panel');
  const before = { panel: await box(panel), requirements: await box(requirements) };
  await page.screenshot({ path: testInfo.outputPath('craft-ranges-before.png'), fullPage: true });
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeEnabled();
  const table = page.getByRole('table', { name: 'Rune builds' });
  const headers = await table.getByRole('columnheader').allInnerTexts();
  const speed = headers.findIndex((text) => text.trim() === 'SPD');
  expect(speed).toBeGreaterThan(0);
  const rows = table.getByRole('row').filter({ has: page.getByRole('button', { name: /^Show build \d+$/ }) });
  expect(await rows.count()).toBeGreaterThan(0);
  for (const row of await rows.all()) {
    expect(Number((await row.getByRole('cell').nth(speed).innerText()).replace(/\D/g, ''))).toBeLessThanOrEqual(170);
    await expect(row).not.toHaveAttribute('data-stale', 'true');
  }
  expect(await box(panel)).toEqual(before.panel);
  expect(await box(requirements)).toEqual(before.requirements);
  await expect(page.getByLabel('Spd: at most', { exact: true })).toHaveValue('170');
  await page.screenshot({ path: testInfo.outputPath('craft-ranges-after.png'), fullPage: true });
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Build 1', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('craft-ranges-build.png'), fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeFocused();
});


test('selection and adjustment choices keep their boxes and survive a reload', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(account);
  await openOptimization(page);
  /* The preset leads the panel; an account with no saved decks has Scenario alone, chosen. */
  const preset = page.getByLabel('Preset', { exact: true });
  await expect(preset).toHaveValue('scenario');
  await expect(preset.locator('option')).toHaveText(['Scenario']);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await rankUnranked(page);
  const settings = page.getByRole('complementary', { name: 'Settings' });
  const before = await box(settings);
  const fields = settings.locator('input, select');
  const positions = await Promise.all((await fields.all()).map(box));
  await page.screenshot({ path: testInfo.outputPath('selection-before.png'), fullPage: true });
  const odd = settings.getByLabel('Slot 1/3/5 only counts at +12');
  await odd.check();
  await settings.getByLabel('Count unfinished runes at their +15 main stat').uncheck();
  await expect(odd).toBeDisabled(); await expect(odd).toBeChecked();
  await settings.getByLabel('Limit changes').check();
  const maximum = settings.getByLabel('Maximum changes');
  await expect(maximum).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeDisabled();
  await maximum.fill('0'); await expect(maximum).toHaveValue('');
  await maximum.fill('7'); await expect(maximum).toHaveValue('');
  await maximum.fill('1');
  await expect(page.getByRole('button', { name: 'Calculate', exact: true })).toBeEnabled();
  await maximum.fill('6');
  await settings.getByLabel('Just fill in empty slots').check();
  /* Scenario ranks by its own priority list, so Include decides there too. */
  await expect(settings.getByLabel('Include runes already engraved in Scenario')).toBeEnabled();
  await settings.getByLabel('Only runes not already engraved in Scenario').check();
  await expect(settings.getByLabel('Include runes already engraved in Scenario')).toBeDisabled();
  await settings.getByLabel('Count unfinished runes at their +15 main stat').check();
  await settings.getByRole('radio', { name: 'Theoretical', exact: true }).first().check();
  await settings.getByRole('radio', { name: 'Theoretical', exact: true }).last().check();
  await settings.getByRole('radio', { name: 'Owned only', exact: true }).first().check();
  await settings.getByLabel('Gems: roll').selectOption('maximum');
  await settings.getByRole('radio', { name: 'Theoretical', exact: true }).first().check();
  expect(await box(settings)).toEqual(before);
  expect(await Promise.all((await fields.all()).map(box))).toEqual(positions);
  await page.screenshot({ path: testInfo.outputPath('selection-after.png'), fullPage: true });
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  const table = page.getByRole('table', { name: 'Rune builds' });
  await expect(table.getByRole('columnheader', { name: 'Changes', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show build 2', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show build 1', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Build 1' });
  await expect(detail.getByText('As it is', { exact: true })).toHaveCount(6);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(settings.getByLabel('Just fill in empty slots')).toBeChecked();
  await expect(settings.getByLabel('Slot 1/3/5 only counts at +12')).toBeChecked();
  await expect(settings.getByLabel('Only runes not already engraved in Scenario')).toBeChecked();
  await expect(settings.getByLabel('Include runes already engraved in Scenario')).toBeDisabled();
  await expect(settings.getByLabel('Include runes already engraved in Scenario')).not.toBeChecked();
  await expect(settings.getByLabel('Maximum changes')).toHaveValue('6');
  await expect(settings.getByLabel('Gems: roll')).toHaveValue('maximum');
  await maximum.fill('');
  await settings.getByLabel('Limit changes').uncheck();
  await page.reload();
  await expect(maximum).toHaveValue('');
  await expect(settings.getByLabel('Just fill in empty slots')).toBeChecked();
});

test('an empty monster respects the maximum changes when filling its six slots', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await freshWorkspace(page);
  const game = JSON.parse(readFileSync(account, 'utf8'));
  const monster = game.unit_list.find((unit: { unit_id: number }) => unit.unit_id === 11);
  monster.runes = [];
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'empty-slots.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(game)),
  });
  await openOptimization(page);
  await page.getByLabel('Monster', { exact: true }).selectOption('11');
  await page.getByLabel('Just fill in empty slots').check();
  await page.getByLabel('Limit changes').check();
  await page.getByLabel('Maximum changes').fill('1');
  await page.screenshot({ path: testInfo.outputPath('empty-slots-before.png'), fullPage: true });
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'builds checked' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toHaveCount(0);
  await page.getByLabel('Maximum changes').fill('6');
  await rankUnranked(page);
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show build 1', exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: 'Rune builds' });
  const changesHeading = table.getByRole('columnheader', { name: 'Changes', exact: true });
  expect(await changesHeading.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const column = await table.getByRole('columnheader').allTextContents();
  const at = column.findIndex((text) => text.includes('Changes'));
  for (const row of await table.locator('tbody tr').all()) {
    if (await row.getByRole('button', { name: /^Show build/ }).count()) await expect(row.getByRole('cell').nth(at)).toHaveText('6');
  }
  await page.screenshot({ path: testInfo.outputPath('empty-slots-after.png'), fullPage: true });
});
