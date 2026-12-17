import { expect, test } from './test-fixtures';
import type { Page } from './test-fixtures';
import { readFileSync } from 'node:fs';
import { holdWorkerRequests } from './hold-worker-requests';

/** Opens a section bar, leaving one that already stands open. Recommendations
    opens by itself, so a click would close it. */
async function openSection(page: Page, title: string) {
  const summary = page.locator('summary').filter({ hasText: title });
  if (!(await summary.evaluate((node) => node.parentElement?.hasAttribute('open')))) await summary.click();
}


/**
 * Live sync replaces the whole import every time the game changes. A reader
 * scrolled down Best use or What's missing must stay where they are: nothing in
 * the results may empty, even for a moment, while the change is worked in.
 */
const account = JSON.parse(readFileSync(new URL('./fixtures/craft-account.json', import.meta.url), 'utf8'));
const version = /recommendedHelperVersion = '(\d+\.\d+\.\d+)'/.exec(readFileSync(new URL('../app/domain/shared/helper-version.ts', import.meta.url), 'utf8'))![1];

/* Thirty more Violent runes from +12, so each ranking is ten cards long and the page scrolls. */
const source = account.runes.find((rune: { rune_id: number }) => rune.rune_id === 101);
const tall = { ...account, runes: [...account.runes, ...Array.from({ length: 30 }, (_, index) => ({ ...source, rune_id: 10000 + index,
  sec_eff: [[2, 8, 0, 0], [9, 4 + index % 8, 0, 0], [10, 3 + index % 9, 0, 0]] }))] };

async function liveHelper(page: Page, change?: (data: typeof tall, revision: number) => void) {
  let revision = 1;
  await page.route((url) => url.origin === 'http://127.0.0.1:37654' && (url.pathname === '/health' || url.pathname === '/profile'), async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*' };
    const identity = { instanceId: 'craft-live', sessionId: 1, revision };
    if (new URL(route.request().url()).pathname === '/health') {
      await route.fulfill({ headers, json: { ...identity, running: true, version, profileReady: true, missedChanges: [], lastError: null,
        restartRequired: false, gameStartedBeforeHelper: false, gameLoginPending: false, gameRunning: true } });
      return;
    }
    const data = structuredClone(tall);
    /* From the second revision on, one rune has been powered up in the game. */
    if (revision > 1) data.runes.find((rune: { rune_id: number }) => rune.rune_id === 10029).upgrade_curr = 13;
    change?.(data, revision);
    await route.fulfill({ headers, json: { ...identity, updatedAt: new Date().toISOString(), source: 'live', data } });
  });
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.evaluate(async () => {
    const storagePath = '/app/platform/browser-storage.ts', importsPath = '/app/domain/profiles/preference-defaults.ts';
    const { savePreferences } = await import(storagePath);
    const { blankPreferences } = await import(importsPath);
    localStorage.clear(); sessionStorage.clear();
    await savePreferences({ ...blankPreferences(), importRoute: 'direct', directImportMode: 'live', updatedAt: new Date(Date.now() + 1000).toISOString() });
  });
  await page.reload();
  await expect(page.getByRole('complementary', { name: 'Imported game data' })).toContainText('34 runes');
  return { advance: () => { revision += 1; } };
}

for (const [title, mode] of [['Recommendations', 'recommendations'], ['Best use for this', 'selected'], ["What's missing", 'missing']] as const) {
  test(`${title} keeps the leading SPD rune until its new grind has been calculated`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const workers = await holdWorkerRequests(page);
    const helper = await liveHelper(page, (data, revision) => {
      const rune = data.runes.find((entry: { rune_id: number }) => entry.rune_id === 102);
      rune.upgrade_curr = 15;
      rune.sec_eff = [[2, 8, 0, 0], [8, 30, 0, revision === 1 ? 1 : revision === 2 ? 2 : 5], [9, 6, 0, 0], [10, 5, 0, 0]];
    });
    await page.getByRole('navigation').getByRole('button', { name: 'Gems & Grinds' }).click();
    await openSection(page, title);
    const panel = page.locator(`[data-mode="${mode}"]`);
    await panel.getByRole('combobox', { name: 'Narrow the list to one stat' }).selectOption('8');
    await page.screenshot({ path: testInfo.outputPath('before-calculation.png'), fullPage: true });
    await expect(panel.locator('.craft-recommendation')).toHaveCount(0);
    await panel.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Processor');
    const ranking = panel.locator('.craft-stat-rankings');
    const first = ranking.locator('.craft-recommendation').first();
    await expect(first.locator('.rune-sub').filter({ hasText: 'SPD' }).first()).toContainText('+31');
    const contents = await ranking.textContent();
    const bounds = await ranking.boundingBox();
    await page.screenshot({ path: testInfo.outputPath('before-sync.png'), fullPage: true });
    await workers.hold();
    helper.advance();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Calculating');
    await page.screenshot({ path: testInfo.outputPath('during-sync.png'), fullPage: true });
    expect(await ranking.textContent()).toBe(contents);
    expect(await ranking.boundingBox()).toEqual(bounds);
    await workers.release();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Processor');
    await expect(first.locator('.rune-sub').filter({ hasText: 'SPD' }).first()).toContainText('+32');
    expect(await ranking.boundingBox()).toEqual(bounds);
    await page.screenshot({ path: testInfo.outputPath('after-sync.png'), fullPage: true });
    /* Once the rune really cannot improve, remove it with the finished answer,
       preserving the last complete answer throughout this second sync too. */
    const updated = await ranking.textContent();
    await workers.hold();
    helper.advance();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Calculating');
    expect(await ranking.textContent()).toBe(updated);
    await workers.release();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Processor');
    await expect(ranking.getByRole('button', { name: 'Violent rune, slot 2', exact: true })).toHaveCount(0);
  });
}

/* A Cairos run levels a monster to 40 while the page is open. Its base stats move
   the reference averages, which the game changed and the user did not: the answer
   keeps the averages it was calculated under, and only the changed rune is asked. */
test('A monster reaching level 40 in the game keeps the answer on the page', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const workers = await holdWorkerRequests(page);
  const helper = await liveHelper(page, (data, revision) => {
    const farmed = { ...data.unit_list[0], unit_id: 990001, con: 1500, atk: 1100, def: 300, unit_level: revision === 1 ? 39 : 40,
      runes: [], artifacts: [] };
    data.unit_list = [...data.unit_list, farmed];
    const rune = data.runes.find((entry: { rune_id: number }) => entry.rune_id === 102);
    rune.upgrade_curr = 15;
    rune.sec_eff = [[2, 8, 0, 0], [8, 30, 0, 1], [9, 6, 0, 0], [10, 5, 0, 0]];
  });
  await page.getByRole('navigation').getByRole('button', { name: 'Gems & Grinds' }).click();
  await openSection(page, 'Recommendations');
  const panel = page.locator('[data-mode="recommendations"]');
  await panel.getByRole('combobox', { name: 'Narrow the list to one stat' }).selectOption('8');
  await panel.getByRole('button', { name: 'Calculate', exact: true }).click();
  await expect(panel.locator('.calculation-actions-status')).toContainText('Processor');
  const results = panel.locator('.craft-best-use-results');
  await expect(results.locator('.craft-recommendation').first()).toBeVisible();
  const cards = await results.locator('.craft-recommendation').count();
  await page.screenshot({ path: testInfo.outputPath('before-level-40.png'), fullPage: true });
  /* The same sync powers a rune up: only an answer still held asks about it. */
  await workers.hold();
  helper.advance();
  await expect(panel.locator('.calculation-actions-status')).toContainText('Calculating');
  await expect(panel.getByText('Something changed since the last calculation')).toHaveCount(0);
  await expect(results.locator('.craft-recommendation')).toHaveCount(cards);
  await workers.release();
  await expect(panel.locator('.calculation-actions-status')).toContainText('Processor');
  await expect(panel.getByText('Something changed since the last calculation')).toHaveCount(0);
  await expect(results.locator('.craft-recommendation')).toHaveCount(cards);
  await page.screenshot({ path: testInfo.outputPath('after-level-40.png'), fullPage: true });
});

/* Every rune a calculated Keep, as Clean-up's table would leave it, so Only keep-runes shows the whole tall list. */
const seedKeepers = (page: Page) => page.evaluate(async () => {
  const storagePath = '/app/platform/browser-storage.ts', importsPath = '/app/domain/profiles/preference-defaults.ts', runesPath = '/app/domain/runes/runes.ts';
  const importer = await (await fetch('/app/features/rune-cleanup/use-rune-keepers.ts')).text();
  const memoryPath = /["'](\/app\/workspace\/jobs\/rune-advice-memory\.ts[^"']*)["']/.exec(importer)?.[1] ?? '/app/workspace/jobs/rune-advice-memory.ts';
  const { loadImportedGame } = await import(storagePath);
  const { blankPreferences } = await import(importsPath);
  const { rememberRuneAdvice } = await import(memoryPath);
  const { readRunes } = await import(runesPath);
  const game = await loadImportedGame();
  const preferences = blankPreferences();
  const runes = readRunes(game.data);
  const keep = { verdict: 'keep', reason: '', maxValue: 0, qualityShare: null, requirement: null, readingChance: null, chance: 0, role: null,
    rank: 'broken', craftedLines: null, buildMains: null, readings: null };
  rememberRuneAdvice({ data: game.data, settings: preferences.runePotential, roles: preferences.runeRoles },
    runes, new Map(runes.map((rune: { id: string }) => [rune.id, keep])));
});

/** Every scroll position the window passes through from now on. */
const watchScroll = (page: Page) => page.evaluate(() => {
  const seen: number[] = [];
  (window as unknown as { scrollSeen: number[] }).scrollSeen = seen;
  window.addEventListener('scroll', () => seen.push(window.scrollY));
});

for (const [title, mode] of [['Best use for this', 'selected'], ["What's missing", 'missing']] as const) {
  test(`${title} stays where the reader is while live sync changes a rune`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const helper = await liveHelper(page);
    if (mode === 'selected') await seedKeepers(page);
    await page.getByRole('navigation').getByRole('button', { name: 'Gems & Grinds' }).click();
    await openSection(page, title);
    const panel = page.locator(`[data-mode="${mode}"]`);
    const cards = panel.locator('.craft-recommendation');
    await panel.getByRole('button', { name: 'Enchanted gem', exact: true }).click();
    /* The assumption this account's ranking was written for: a two-thirds roll. */
    await panel.getByRole('combobox', { name: 'How well the roll is assumed to land' }).selectOption('two-thirds');
    await panel.getByRole('slider', { name: 'Number of runes listed in each ranking' }).fill('2');
    /* Chosen before Calculate, which then asks Rune Clean-up too (`AGENTS.md` §5). */
    if (mode === 'selected') await panel.getByRole('group', { name: 'Only keep-runes', exact: true }).getByRole('button', { name: 'Yes' }).click();
    await panel.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(panel.locator('.calculation-actions-status')).toContainText('Processor', { timeout: 120_000 });
    await expect(cards.first()).toBeVisible();
    await cards.last().scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const before = await page.evaluate(() => window.scrollY);
    expect(before, 'the results should reach well below the fold').toBeGreaterThan(400);
    await page.screenshot({ path: testInfo.outputPath(`${mode}-scrolled-before.png`) });

    await watchScroll(page);
    const status = panel.locator('.calculation-actions-status');
    const answered = await status.textContent();
    helper.advance();
    /* The changed rune is judged again on its own, so the status reports a new answer. */
    await expect(status).not.toHaveText(answered!, { timeout: 30_000 });
    await expect(status).toContainText('Processor', { timeout: 120_000 });
    const seen = await page.evaluate(() => (window as unknown as { scrollSeen: number[] }).scrollSeen);
    expect(seen.filter((y) => Math.abs(y - before) > 1), `scroll positions while live sync changed a rune: ${seen.join(', ')}`).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await expect(cards.first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`${mode}-scrolled-after.png`) });
  });
}

test('Both box views share one live update and one stop button', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const workers = await holdWorkerRequests(page);
  const helper = await liveHelper(page, (data, revision) => {
    const rune = data.runes.find((entry: { rune_id: number }) => entry.rune_id === 102);
    rune.upgrade_curr = 15;
    rune.sec_eff = [[2, 8, 0, 0], [8, 30, 0, revision], [9, 6, 0, 0], [10, 5, 0, 0]];
  });
  await page.getByRole('navigation').getByRole('button', { name: 'Gems & Grinds' }).click();
  await openSection(page, 'Best use for this');
  const box = page.locator('[data-mode="recommendations"]');
  const selected = page.locator('[data-mode="selected"]');
  const views = [box, selected];
  const status = (view: typeof box) => view.locator('.calculation-actions-status');
  const ranking = (view: typeof box) => view.locator('.craft-stat-rankings');
  const speed = (view: typeof box) => ranking(view).locator('.craft-recommendation').first().locator('.rune-sub').filter({ hasText: 'SPD' }).first();
  const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(name + '.png'), fullPage: true });
  for (const view of views) {
    await view.getByRole('combobox', { name: 'Narrow the list to one stat' }).selectOption('8');
    await expect(view.locator('.craft-recommendation')).toHaveCount(0);
  }
  await shot('empty');
  await box.locator('.calculate-button').click();
  for (const view of views) await expect(speed(view)).toContainText('+31');
  await shot('before');
  const bounds = await Promise.all(views.map(view => ranking(view).boundingBox()));
  await workers.hold();
  helper.advance();
  for (const view of views) await expect(status(view)).toContainText('Calculating');
  await shot('pending');
  expect(await workers.craftRequests()).toBe(2);
  expect(await status(box).textContent()).toEqual(await status(selected).textContent());
  expect(await Promise.all(views.map(view => ranking(view).boundingBox()))).toEqual(bounds);
  await workers.release();
  for (const view of views) await expect(speed(view)).toContainText('+32');
  await shot('complete');
  expect(await Promise.all(views.map(view => ranking(view).boundingBox()))).toEqual(bounds);
  await workers.hold();
  helper.advance();
  for (const view of views) await expect(status(view)).toContainText('Calculating');
  await selected.locator('.calculate-button').click();
  await workers.release();
  for (const view of views) {
    await expect(status(view)).toContainText('Processor');
    await expect(speed(view)).toContainText('+32');
  }
  await shot('cancelled');
  expect(await workers.craftRequests()).toBe(3);
  await workers.hold();
  await selected.locator('.calculate-button').click();
  for (const view of views) await expect(status(view)).toContainText('Calculating');
  await page.locator('summary').filter({ hasText: 'Best use for this' }).click();
  await workers.release();
  await expect(speed(box)).toContainText('+33');
  expect(await workers.craftRequests()).toBe(4);
});
