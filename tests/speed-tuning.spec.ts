import { expect, test } from './test-fixtures';
import type { Locator, Page } from './test-fixtures';
import { readFileSync } from 'node:fs';

/**
 * Speed Tuning reads the account's presets (`docs/DECK-PRESETS.md` §5): every
 * preset with a monster is a line in its content's column, its monsters and
 * leader are the game's, and only the turn order wanted and the what-ifs tried
 * are the user's to state — kept for the team, its content and its species,
 * and shown in the order it moves in until one is stated.
 */

/* Bernard 1, Megan 2, Verdehile 3, Lushen #1 4, Lushen #2 5, Veromos 6. */
const base = JSON.parse(readFileSync(new URL('./fixtures/speed-account.json', import.meta.url), 'utf8'));
const deck = (type: number, seq: number, members: number[], extra: Record<string, unknown> = {}) =>
  ({ deck_type: type, deck_seq: seq, unit_id_list: members, equip: null, ...extra });
const withPresets = {
  ...base,
  deck_list: [
    deck(24, 101, [2, 1, 4, 6, 3]),
    deck(24, 102, [4, 5, 0, 0, 0]),
    deck(24, 201, [2, 1], { leader_unit_id: 2 }),
    deck(24, 301, [3, 6], { leader_unit_id: 3 }),
    deck(1, 1, [1, 4, 5, 2]),
    deck(1, 2, [6, 0, 0, 0]),
    /* A saved deck with nobody in it is no team to tune. */
    deck(1, 3, [0, 0, 0, 0]),
    deck(6, 1, [6]),
    deck(99, 1, [1]),
  ],
  defense_deck_info: { unit_id_list: [5, 0, 0, 0], equip: null },
};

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

async function importAccount(page: Page, data: unknown = withPresets, name = 'speed-presets.json') {
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.getByText(name).first()).toBeVisible();
}

async function openSpeedTuning(page: Page) {
  await page.getByRole('navigation').getByRole('button', { name: 'Speed Tuning' }).click();
  await expect(page.getByRole('heading', { name: 'Speed Tuning', exact: true })).toBeVisible();
}

/* A preset's line, named by its preset. */
const presetLine = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name: new RegExp(`^${name.replace(/[()]/g, '\\$&')}: `) });

/* Collapsed table borders land rows on half pixels, so heights agree within one. */
function expectSameHeight(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);
}

async function box(locator: Locator) {
  const measured = await locator.boundingBox();
  if (!measured) throw new Error('The element has no box.');
  return measured;
}

async function keyToNextFrame(field: Locator, key: string): Promise<number> {
  await field.evaluate((input) => {
    input.removeAttribute('data-next-frame-ms');
    input.addEventListener('keydown', () => {
      const started = performance.now();
      requestAnimationFrame(() => input.setAttribute('data-next-frame-ms', String(performance.now() - started)));
    }, { once: true });
  });
  await field.press(key);
  await expect(field).toHaveAttribute('data-next-frame-ms', /\d/);
  return Number(await field.getAttribute('data-next-frame-ms'));
}

async function keepSpeedOrder(page: Page, content: 'giants' | 'unnamed', masterIds: number[]) {
  await page.evaluate(({ content, members }) => {
    const preferences = JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}');
    localStorage.setItem('jaswa-preferences', JSON.stringify({ ...preferences, speedTuning: {
      teams: [{ content, orderStated: true, noSpeedTuning: false, members }],
    }, updatedAt: new Date(Date.now() + 1000).toISOString() }));
  }, { content, members: masterIds.map((masterId) => ({ masterId: String(masterId) })) });
  await page.reload();
}

test('an empty workspace says what Speed Tuning needs', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await openSpeedTuning(page);
  await expect(page.getByText('Import your game data first.', { exact: false })).toBeVisible();
  /* The presets are the teams: there is nothing to add here. */
  await expect(page.getByRole('button', { name: 'Add…' })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('speed-no-import.png') });
});

test('an account without presets shows three empty columns and its totem', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page, base, 'speed-account.json');
  await openSpeedTuning(page);
  await expect(page.getByRole('region', { name: 'Sky Tribe Totem' })).toContainText('Level 20 of 20+15 % of base speed');
  await expect(page.getByText('No dungeon presets.', { exact: true })).toBeVisible();
  await expect(page.getByText('No arena presets.', { exact: true })).toBeVisible();
  await expect(page.getByText('No other presets.', { exact: true })).toBeVisible();
  await expect(page.locator('.speed-summary')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('speed-empty.png') });
});

test('every preset with a monster is a line under its content, and every line opens its team', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);

  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  const arena = page.getByRole('region', { name: 'Arena', exact: true });
  const other = page.getByRole('region', { name: 'Other presets', exact: true });
  /* Grouped by content in the game's order, numbered within each. */
  await expect(dungeons.locator('.speed-group-title')).toHaveText(["Giant's Keep", "Dragon's Lair", 'Necropolis']);
  await expect(dungeons.getByRole('region', { name: "Giant's Keep" }).locator('.speed-summary-preset')).toHaveText(['1', '2']);
  /* The arena column opens on its defences, above the attack teams. */
  await expect(arena.locator('.speed-group-title')).toHaveText(['Arena Defense', 'Arena Attack']);
  /* Arena Attack 3 saved nobody, so it is no line. */
  await expect(arena.getByRole('region', { name: 'Arena Attack' }).locator('.speed-summary')).toHaveCount(2);
  await expect(other.locator('.speed-group-title')).toHaveText(['Trial of Ascension', 'Not yet named']);

  /* A content without enemy data, and a deck whose content is not yet named,
     are teams like any other: judged on their own turn order and opened alike. */
  const trial = presetLine(other, 'Trial of Ascension 1');
  await expect(trial).toBeEnabled();
  await expect(trial.locator('.speed-summary-state')).toHaveText('Turn order holds');
  await expect(trial.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'good');
  const unnamed = presetLine(other, 'Preset 99 · 1');
  await expect(unnamed).toBeEnabled();
  await expect(unnamed.locator('.speed-summary-name')).toHaveText(['Bernard (2A)']);
  await page.screenshot({ path: testInfo.outputPath('speed-page-presets.png'), fullPage: true });

  await trial.click();
  const trialTeam = page.getByRole('dialog', { name: 'Trial of Ascension 1' });
  /* Five places, as a Trial of Ascension deck has, and no enemies to cut in. */
  await expect(trialTeam.locator('.speed-slot')).toHaveCount(5);
  await expect(trialTeam.getByRole('columnheader', { name: 'Combat speed' })).toBeVisible();
  await expect(trialTeam.getByText('No enemy data for this content')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('speed-trial-team.png') });
  await trialTeam.getByRole('button', { name: 'Close' }).click();
  await expect(trialTeam).toBeHidden();

  await unnamed.click();
  const unnamedTeam = page.getByRole('dialog', { name: 'Preset 99 · 1' });
  /* Nothing says how many a deck of an unknown content holds, so it has the places it fills. */
  await expect(unnamedTeam.locator('.speed-slot')).toHaveCount(1);
  await expect(unnamedTeam.getByRole('columnheader', { name: 'Combat speed' })).toBeVisible();
});

test('a team marked as not speed tuned drops its enemy cut-in and keeps its own order verdict', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const line = presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1");
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  const lineBefore = await box(line);
  const nextLine = presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 2");
  const nextBefore = await box(nextLine);
  await page.screenshot({ path: testInfo.outputPath('speed-summary-tuned.png') });
  await line.click();
  const card = page.getByRole('dialog', { name: "Giant's Keep 1" });
  const toggle = card.getByRole('checkbox', { name: 'No speed tuning' });
  /* Off until the user says otherwise, at the right edge under the last slot. */
  await expect(toggle).not.toBeChecked();
  const [label, lastSlot, enemySection] = [card.locator('.speed-no-tuning .checkbox-row'), card.locator('.speed-slot').last(),
    card.getByRole('region', { name: 'Enemy cut in' })];
  const [cardBefore, labelBox, slotBox] = [await box(card), await box(label), await box(lastSlot)];
  /* It opens centred in the backdrop's room, as every overlay does — within a
     few pixels, and far from the top it would hug if it were pinned there. */
  const room = await card.evaluate((panel) => {
    const backdrop = panel.parentElement as HTMLElement;
    const style = getComputedStyle(backdrop);
    const outer = backdrop.getBoundingClientRect();
    return { top: outer.top + parseFloat(style.paddingTop), bottom: outer.bottom - parseFloat(style.paddingBottom) };
  });
  expect(Math.abs((cardBefore.y - room.top) - (room.bottom - cardBefore.y - cardBefore.height))).toBeLessThanOrEqual(8);
  expect(labelBox.y).toBeGreaterThanOrEqual(slotBox.y + slotBox.height - 1);
  expect(Math.abs(labelBox.x + labelBox.width - (slotBox.x + slotBox.width))).toBeLessThanOrEqual(1);
  await expect(enemySection).toBeVisible();
  await card.screenshot({ path: testInfo.outputPath('speed-tuned.png') });

  await toggle.check();
  /* The whole enemy section goes — heading, table and Ticks — and the overlay
     closes up on what is left. It is held at the top, so only its bottom edge
     comes up: the top, the slots and the switch stay exactly where they were. */
  await expect(enemySection).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Ticks' })).toHaveCount(0);
  const cardAfter = await box(card);
  expect(cardAfter.height).toBeLessThan(cardBefore.height);
  expect(cardAfter.y).toBe(cardBefore.y);
  expect(await box(label)).toEqual(labelBox);
  expect(await box(lastSlot)).toEqual(slotBox);
  /* Each monster still says whether it is in place and which turns it takes, and nothing about enemies. */
  const verdicts = card.locator('.speed-verdict');
  await expect(verdicts.first()).toContainText(/In place|Too fast|Too slow|Tied/);
  for (const text of await verdicts.allTextContents()) {
    expect(text).not.toContain('cuts in');
    /* A place in the team's own order, with no enemy turn counted in it: five monsters, five places. */
    for (const [, place] of text.matchAll(/moves (\d+)/g)) expect(Number(place)).toBeLessThanOrEqual(5);
  }
  /* Megan moved 8th behind the enemies' turns; now her place is the team's own,
     and in the order the team moves in, that is last: in place. */
  await expect(verdicts.last()).toHaveText('In place · moves 5th');
  await card.screenshot({ path: testInfo.outputPath('speed-not-tuned.png') });

  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card).toHaveCount(0);
  await expect(line.locator('.speed-summary-state')).toHaveText('Turn order holds · No speed tuning');
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'good');
  expect(await box(line)).toEqual(lineBefore);
  expect(await box(nextLine)).toEqual(nextBefore);
  await page.screenshot({ path: testInfo.outputPath('speed-summary-not-tuned.png') });
  /* Kept for the team, with no order of the user's: it still follows the runes. */
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning?.teams?.[0]))
    .toMatchObject({ content: 'giants', orderStated: false, noSpeedTuning: true });

  /* Kept across a reload, and undone the same way, which leaves nothing stated. */
  await page.reload();
  await openSpeedTuning(page);
  await expect(line.locator('.speed-summary-state')).toHaveText('Turn order holds · No speed tuning');
  await line.click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning?.teams)).toEqual([]);

  /* A single member has no teammate to overtake; its order still holds. */
  const solo = presetLine(page.getByRole('region', { name: 'Arena', exact: true }), 'Arena Attack 2');
  await solo.click();
  const soloCard = page.getByRole('dialog', { name: 'Arena Attack 2' });
  await soloCard.getByRole('checkbox', { name: 'No speed tuning' }).check();
  await soloCard.getByRole('button', { name: 'Save changes' }).click();
  await expect(solo.locator('.speed-summary-state')).toHaveText('Turn order holds · No speed tuning');
  await expect(solo.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'good');
});

test('a tie is not out of place, but a dungeon enemy cutting in fails the preset', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const team = presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 2");
  await expect(team.locator('.speed-summary-name')).toHaveText(['Lushen #1', 'Lushen #2']);
  await expect(team.locator('.speed-summary-state')).toHaveText('Tied · position decides · Enemy can cut in (stage 2, 4)');
  await expect(team.locator('.speed-summary-state')).not.toContainText('out of place');
  await expect(team.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  await team.screenshot({ path: testInfo.outputPath('speed-tied-team-cut-in.png') });
  await team.click();
  const dialog = page.getByRole('dialog', { name: "Giant's Keep 2" });
  await expect(dialog.locator('.speed-slot').nth(0).locator('.speed-verdict')).toHaveText('Tied with Lushen #2. Position decides. · enemy cuts in (stages 2, 4)');
  await expect(dialog.locator('.speed-slot').nth(1).locator('.speed-verdict')).toHaveText('Tied with Lushen #1. Position decides. · enemy cuts in (stages 2, 4)');
  await expect(dialog.locator('.speed-verdict[data-state="bad"]')).toHaveCount(2);
  /* The slots the preset leaves empty keep their rows. */
  await expect(dialog.locator('.speed-slot')).toHaveCount(5);
  await expect(dialog.locator('.speed-slot-empty')).toHaveText(['3Empty in this preset', '4Empty in this preset', '5Empty in this preset']);
});

test('a line\'s names are dragged within it to change the team\'s order, kept at once', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  const line = presetLine(dungeons, "Giant's Keep 1");
  const names = line.locator('.speed-summary-name');
  await expect(names).toHaveText(['Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile', 'Megan (2A)']);
  const others = presetLine(dungeons, "Giant's Keep 2");
  const [lineBefore, othersBefore] = [await box(line), await box(others)];

  /* Lushen taken by its name and dropped to the left of Bernard. */
  const lushen = await box(line.locator('.speed-summary-member').nth(1));
  const bernard = await box(line.locator('.speed-summary-member').nth(0));
  await page.mouse.move(lushen.x + lushen.width / 2, lushen.y + lushen.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(lushen.x + lushen.width / 2 - (lushen.x - bernard.x + 4) * step / 8, bernard.y + bernard.height / 2);
  }
  await page.mouse.move(bernard.x + 3, bernard.y + bernard.height / 2);
  /* The preview is the line drawn in the drop's order, before anything is kept. */
  await expect(line.locator('.speed-summary-member[data-dragging] .speed-summary-name')).toHaveText('Lushen #1');
  await expect(line.locator('.speed-summary-member[data-dragging]')).toHaveCSS('order', '0');
  await page.screenshot({ path: testInfo.outputPath('speed-line-drag-preview.png') });
  await page.mouse.up();

  const stated = ['Lushen #1', 'Bernard (2A)', 'Veromos', 'Verdehile', 'Megan (2A)'];
  await expect(names).toHaveText(stated);
  /* A drop is not a click: the team's overlay stays shut, and nothing beyond the line moved. */
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await box(line)).y).toBe(lineBefore.y);
  expect(await box(others)).toEqual(othersBefore);
  /* Kept as the team's order, by species, as Save in the overlay would keep it, and the overlay opens on it. */
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning?.teams))
    .toEqual([{ content: 'giants', members: ['13413', '11533', '19215', '14712', '15931'].map((masterId) => ({ masterId })), orderStated: true, noSpeedTuning: false }]);
  await page.reload();
  await openSpeedTuning(page);
  await expect(names).toHaveText(stated);
  await line.click();
  await expect(page.getByRole('dialog', { name: "Giant's Keep 1" }).locator('.speed-monster .monster-name')).toHaveText(stated);
  await page.keyboard.press('Escape');

  /* A line Speed Tuning cannot judge has no team order to drag. */
  await expect(presetLine(page.getByRole('region', { name: 'Other presets', exact: true }), 'Preset 99 · 1')
    .locator('.speed-summary-member[draggable="true"]')).toHaveCount(0);
});

test('tunes a dungeon preset, explains every miss, and keeps the card still', async ({ page }, testInfo) => {
  /* Long on purpose — a whole preset reordered, edited, saved and reloaded — and
     run beside every other spec against one dev server. Twenty seconds on a
     quiet machine ran past the default thirty under load, so the budget is set
     for the load rather than the quiet. */
  test.setTimeout(90_000);
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);

  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  const headBefore = await box(dungeons.getByRole('heading', { name: 'Dungeons' }));
  const line = presetLine(dungeons, "Giant's Keep 1");
  /* The line lists the team in the order it moves in until the user asks for
     another — not the preset's slots, which put Megan first. In order, but stage
     2's enemies get a turn before the last monster's first, read off the same
     ticks the Ticks view draws, and that fails the team. */
  const moving = ['Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile', 'Megan (2A)'];
  await expect(line.locator('.speed-summary-name')).toHaveText(moving);
  await expect(line.locator('.speed-summary-state')).toHaveText('Enemy can cut in (stage 2)');
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  const lineBox = await box(line);

  /* Opened, nothing is edited yet: Escape closes it and the line has focus again. */
  await line.click();
  const card = page.getByRole('dialog', { name: "Giant's Keep 1" });
  await expect(card.getByRole('heading', { name: "Giant's Keep 1" })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  await expect(card.getByLabel('Select dungeon')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(line).toBeFocused();
  await line.click();

  /* The dungeon's facts and every stage's row are there before anything moves. */
  await expect(card.locator('.speed-dungeon-facts')).toContainText(/Fastest enemy\d+ combat speedAcc needed\d+%/);
  /* The way to the preset stands at the right of the facts, on their row. */
  const editPreset = card.getByRole('button', { name: 'Edit preset', exact: true });
  await expect(editPreset).toBeEnabled();
  const [factsBox, editBox] = await Promise.all([box(card.locator('.speed-dungeon-facts')), box(editPreset)]);
  expect(editBox.x).toBeGreaterThan(factsBox.x + factsBox.width);
  expect(editBox.y + editBox.height / 2).toBeGreaterThan(factsBox.y);
  expect(editBox.y + editBox.height / 2).toBeLessThan(factsBox.y + factsBox.height);
  const enemyTurns = card.getByRole('region', { name: 'Enemy cut in' });
  await expect(enemyTurns.locator('tbody tr')).toHaveCount(4);
  await expect(card.locator('.speed-slot')).toHaveCount(5);
  await expect(card.getByRole('button', { name: 'Ticks' })).toBeEnabled();
  /* The monsters are the preset's: nothing to add, nothing to remove. */
  await expect(card.getByLabel(/^Add a monster/)).toHaveCount(0);
  await expect(card.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  const names = card.locator('.speed-monster .monster-name');
  await expect(names).toHaveText(moving);
  await expect(card.locator('.speed-order')).toHaveText(['1', '2', '3', '4', '5']);
  await expect(card.locator('.speed-combat')).toHaveText(['170', '119', '115', '114', '112']);
  /* Nothing stated, nothing to reset. */
  const resetOrder = card.getByRole('button', { name: 'Reset turn order' });
  await expect(resetOrder).toBeDisabled();
  const resetBox = await box(resetOrder);
  const startBox = await box(card.locator('.speed-team-editor'));
  await page.screenshot({ path: testInfo.outputPath('speed-overlay-opened.png') });
  /* No line sums the team up: each slot says its own verdict. Every first turn
     is where it stands, but stage 2's enemy getting in before the last three is
     a fault of its own: red, and leading their lines. */
  await expect(card.locator('.speed-verdict').first()).toHaveText('In place · moves 1st');
  await expect(card.locator('.speed-verdict').first()).toHaveAttribute('data-state', 'good');
  await expect(card.locator('.speed-verdict[data-state="warn"]')).toHaveCount(0);
  await expect(card.locator('.speed-verdict[data-state="bad"]')).toHaveText([
    /* Stage 2's three enemies move before the third member and are counted.
       Only the third can still get ahead of them between its neighbours, so
       only it is told the combat speed that does; the last two have none. */
    'Enemy cuts in (stage 2) · moves 6th · needs exactly 118 combat speed',
    'Enemy cuts in (stage 2) · moves 7th',
    'Enemy cuts in (stage 2) · moves 8th',
  ]);
  await expect(card.locator('.speed-team-status')).toHaveCount(0);
  /* Each stage names the turn its first enemy follows: whose, and which of
     theirs — a first turn too, since another stage's is a second. Tailwind's
     cooldown leaves Lushen no boosted second turn, so stage 1's enemy follows
     Bernard's own second turn. */
  await expect(enemyTurns.locator('tbody tr').nth(1)).toHaveText('2Lushen #1 (1st turn)');
  await expect(enemyTurns.locator('tbody tr').first().locator('.speed-enemy-after')).toHaveText('Bernard (2A) (2nd turn)');
  /* Each stage ends on whether its first enemy moves before every monster has moved. */
  const cutMarks = enemyTurns.locator('.speed-cut-mark');
  await expect(cutMarks.nth(0)).toHaveAttribute('data-state', 'clear');
  await expect(cutMarks.nth(1)).toHaveAttribute('data-state', 'cut');
  await expect(enemyTurns.getByRole('img', { name: 'Can cut in before Veromos, Verdehile, Megan (2A)' })).toBeVisible();
  await expect(enemyTurns.getByRole('img', { name: 'Cannot cut in' })).toHaveCount(3);
  await expect(card.getByRole('img', { name: /^Bernard \(2A\) — Tailwind: \+34\.5 % attack bar to allies/ })).toBeVisible();
  expectSameHeight((await box(card.locator('.speed-team-editor'))).height, startBox.height);
  await card.screenshot({ path: testInfo.outputPath('speed-team-perfect.png') });

  /* Dragging Megan up slides the others down to where the drop leaves them,
     numbered as drawn, before anything is committed; the drop commits it. */
  const slots = card.locator('.speed-slot');
  const slotBoxes = await Promise.all([0, 1, 2, 3, 4].map((at) => box(slots.nth(at).locator('.speed-monster'))));
  /* Taken by its number: the name is a link, and a link is not a handle. */
  const handle = await box(slots.nth(4).locator('.speed-order'));
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  for (let step = 1; step <= 12; step += 1) {
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 - (slotBoxes[4].y - slotBoxes[0].y) * step / 12);
  }
  await expect(card.locator('.speed-order')).toHaveText(['2', '3', '4', '5', '1']);
  await expect(names).toHaveText(moving);
  /* Drawn aside, not laid out again: the slide moves the rows, never the editor. */
  await expect.poll(async () => Math.abs((await box(slots.nth(0).locator('.speed-monster'))).y - slotBoxes[1].y)).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await box(slots.nth(4).locator('.speed-monster'))).y - slotBoxes[0].y)).toBeLessThanOrEqual(1);
  expectSameHeight((await box(card.locator('.speed-team-editor'))).height, startBox.height);
  await card.screenshot({ path: testInfo.outputPath('speed-team-drag-preview.png') });
  /* One more step, so the drop lands on a target the drag is still over. */
  await page.mouse.move(handle.x + handle.width / 2 + 1, handle.y + handle.height / 2 - (slotBoxes[4].y - slotBoxes[0].y));
  await page.mouse.up();
  await expect(names).toHaveText(['Megan (2A)', 'Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile']);
  await expect(card.locator('.speed-order')).toHaveText(['1', '2', '3', '4', '5']);
  await expect(card.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  /* The order is the user's now, so it can be handed back — in the same box. */
  await expect(resetOrder).toBeEnabled();
  expect(await box(resetOrder)).toEqual(resetBox);
  /* Leaving would drop the draft, so the way to the preset waits for Save, in the same box. */
  await expect(editPreset).toBeDisabled();
  expect(await box(editPreset)).toEqual(editBox);
  /* A draft with edits survives a stray Escape. */
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();

  const saved = card;
  /* Megan asked to move second. The order placed is the authority: Megan,
     moving last of the team, is too slow, and the three below her that move
     first are too fast. */
  await saved.getByRole('button', { name: 'Move Megan (2A) later' }).click();
  const megan = saved.locator('.speed-slot').nth(1);
  /* Her range puts her between Bernard and Lushen #1 as they stand, and the
     enemy getting in comes last. */
  await expect(megan.locator('.speed-verdict')).toHaveText('Too slow · moves 8th · needs 120–169 combat speed · enemy cuts in (stage 2)');
  await expect(megan.locator('.speed-verdict')).toHaveAttribute('data-state', 'bad');
  await expect(saved.locator('.speed-slot').nth(3).locator('.speed-verdict')).toHaveText('Too fast · moves 6th · needs exactly 118 combat speed · enemy cuts in (stage 2)');
  await expect(saved.locator('.speed-verdict[data-state="bad"]')).toHaveCount(4);
  expectSameHeight((await box(saved.locator('.speed-team-editor'))).height, startBox.height);
  await saved.screenshot({ path: testInfo.outputPath('speed-team-out-of-order.png') });

  /* A what-if starts empty, fixes the whole team from inside the interval, and
     empty goes back to the import. */
  const whatIf = saved.getByLabel("What-if combat speed for Megan (2A) in Giant's Keep 1");
  await expect(whatIf).toHaveValue('');
  await expect(whatIf).not.toHaveAttribute('placeholder');
  const help = saved.getByRole('img', { name: 'About what-if combat speed' });
  await help.focus();
  await expect(saved.getByRole('tooltip')).toBeVisible();
  await expect(whatIf).toHaveAccessibleDescription('Enter a combat speed with the totem and leader skills already counted.');
  await whatIf.focus();
  await expect(saved.getByRole('tooltip')).toBeHidden();

  const fields = await saved.getByRole('textbox', { name: /^What-if combat speed for/ }).all();
  expect(fields).toHaveLength(5);
  const table = saved.locator('.speed-team-table');
  const measured = [table, enemyTurns, ...fields];
  const emptyBoxes = await Promise.all(measured.map(box));
  await saved.screenshot({ path: testInfo.outputPath('speed-what-ifs-empty.png') });
  await whatIf.fill('-1');
  await expect(whatIf).toHaveValue('');
  await whatIf.fill('1');
  await expect(megan.locator('.speed-display')).toHaveText('—');
  for (const field of fields) await field.fill('999');
  expect(await Promise.all(measured.map(box))).toEqual(emptyBoxes);
  await saved.screenshot({ path: testInfo.outputPath('speed-what-ifs-full.png') });
  for (const field of fields) await field.fill('');
  expect(await Promise.all(measured.map(box))).toEqual(emptyBoxes);

  /* The what-if is a combat speed: the runes' figure stays where it is, and
     the display speed beside it follows, as the one that gives it. */
  const meganCombat = await megan.locator('.speed-combat').textContent();
  await whatIf.fill('135');
  await expect(saved.locator('.speed-verdict[data-state="bad"]')).toHaveCount(0);
  await expect(megan.locator('.speed-combat')).toHaveText(meganCombat ?? '');
  await expect(megan.locator('.speed-display')).toHaveText('120');
  await whatIf.fill('');
  await expect(saved.locator('.speed-verdict[data-state="bad"]')).toHaveCount(4);
  await whatIf.fill('135');

  /* The preset names no leader, so none is chosen; with live sync off one can be. */
  const verdehileLeads = saved.getByRole('checkbox', { name: "Verdehile leads Giant's Keep 1" });
  await expect(verdehileLeads).toBeEnabled();
  await expect(verdehileLeads).not.toBeChecked();
  const verdehileLead = saved.locator('.speed-slot').filter({ has: page.getByRole('checkbox', { name: "Verdehile leads Giant's Keep 1" }) })
    .locator('.speed-leader-skill');
  await expect(verdehileLead).toHaveText('SPD 28 % · Dungeon');
  await expect(verdehileLead).toHaveAttribute('data-state', 'idle');

  /* Every slot states the combat speeds that put it between its neighbours,
     a slot none can a dash. */
  await expect(saved.getByRole('columnheader', { name: 'Interval' })).toBeVisible();
  await expect(saved.locator('.speed-slot-range')).toHaveText(Array(5).fill(/^(\d+ – \d+|\d+\+|—)$/));
  await expect(saved.locator('.speed-slot-range').first()).toHaveText(/^(\d+\+|—)$/);
  expectSameHeight((await box(saved.locator('.speed-team-editor'))).height, startBox.height);

  /* The turn order opens over the editor, draws every tick until each member
     has had a second turn, keeps its size between views, and Escape closes only it. */
  const opener = saved.getByRole('button', { name: 'Ticks' });
  await opener.click();
  const dialog = page.locator('.speed-turn-dialog');
  await expect(dialog).toBeVisible();
  /* Opened on the worst stage — stage 2, whose enemy gets in — where the verdicts number the turns. */
  await expect(dialog.getByRole('button', { name: 'Stage 2' })).toHaveAttribute('aria-pressed', 'true');
  const shown = dialog.locator('.speed-lanes[data-active]');
  await expect(shown.locator('.speed-lane-turn').first()).toHaveText('1');
  /* The enemies are the game's monsters, by name, a name met twice numbered. */
  await expect(shown.locator('.speed-lane-row[data-enemy] .speed-lane-name')).toHaveText(['Golem (Water) #1', 'Kuhn', 'Golem (Water) #2']);
  for (const name of ['Bernard (2A)', 'Megan (2A)', 'Lushen #1', 'Veromos', 'Verdehile']) {
    const lane = shown.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${name.replace(/[()]/g, '\\$&')}`) }) });
    expect(await lane.getByRole('cell', { name: /: turn \d+ at/ }).count()).toBeGreaterThanOrEqual(2);
  }
  const panelBox = await box(dialog);
  await page.screenshot({ path: testInfo.outputPath('speed-turn-order-stage.png') });
  await dialog.getByRole('button', { name: 'Your team alone' }).click();
  await expect(shown.getByRole('rowheader', { name: /^Enemy/ })).toHaveCount(0);
  await expect(shown.getByRole('rowheader')).toHaveCount(5);
  expect(await box(dialog)).toEqual(panelBox);
  await page.screenshot({ path: testInfo.outputPath('speed-turn-order.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(saved).toBeVisible();
  await expect(opener).toBeFocused();

  /* The line judges the runes engraved, never the experiment: Megan's what-if
     fixes the editor's reading and is saved with the preset, but the page does
     not read it. */
  await saved.getByRole('button', { name: 'Save changes' }).click();
  await expect(saved).toHaveCount(0);
  await expect(line).toBeFocused();
  /* The names follow the order asked for, uncoloured; only the mark and the sentence change. */
  await expect(line.locator('.speed-summary-name')).toHaveText(['Bernard (2A)', 'Megan (2A)', 'Lushen #1', 'Veromos', 'Verdehile']);
  /* With the runes engraved, the three below Megan still move before her, so all four are out of place, and stage 2 still cuts in. */
  await expect(line.locator('.speed-summary-state')).toHaveText('4 of 5 out of place · Enemy can cut in (stage 2)');
  expectSameHeight((await box(dungeons.getByRole('heading', { name: 'Dungeons' }))).y, headBefore.y);
  /* Kept for the team — Giant's Keep and these five species — not for the
     preset: the order wanted, and Megan's what-if. */
  expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning)).toEqual({ teams: [{
    content: 'giants',
    members: [{ masterId: '11533' }, { masterId: '15931', whatIfCombatSpeed: 135 }, { masterId: '13413' }, { masterId: '19215' }, { masterId: '14712' }],
    orderStated: true,
    noSpeedTuning: false,
  }] });
  await page.screenshot({ path: testInfo.outputPath('speed-page-one-team.png') });
  /* Opened again, the what-if is still there, and the overlay reads it. */
  await line.click();
  await expect(saved.getByLabel("What-if combat speed for Megan (2A) in Giant's Keep 1")).toHaveValue('135');
  await expect(saved.locator('.speed-verdict[data-state="bad"]')).toHaveCount(0);
  await saved.getByRole('button', { name: 'Close' }).click();
  await expect(line.locator('.speed-summary-state')).toHaveText('4 of 5 out of place · Enemy can cut in (stage 2)');
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  await expect(line.getByRole('img', { name: 'leader' })).toHaveCount(0);
  expectSameHeight((await box(line)).height, lineBox.height);

  /* Names too long for one line wrap name by name, a name too long for the box
     ends in an ellipsis, and the mark stays inside the box at the right. */
  await line.evaluate((element) => {
    element.querySelectorAll('.speed-summary-name').forEach((name, at) => {
      name.textContent = at === 0 ? 'An extraordinarily long nickname that cannot possibly fit on any line at all, however wide the column grows' : `Long nickname number ${at}`;
    });
  });
  const longBox = await box(line);
  const markBox = await box(line.locator('.speed-summary-mark'));
  expect(await line.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(markBox.x + markBox.width).toBeLessThanOrEqual(longBox.x + longBox.width);
  expect(await line.locator('.speed-summary-name').first().evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await line.screenshot({ path: testInfo.outputPath('speed-line-long-names.png') });

  /* Everything stated survives a reload: the order on the line, the what-if in the overlay. */
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await expect(line.locator('.speed-summary-name')).toHaveText(['Bernard (2A)', 'Megan (2A)', 'Lushen #1', 'Veromos', 'Verdehile']);
  await page.screenshot({ path: testInfo.outputPath('speed-page-out-of-tune.png') });
  await line.click();
  await expect(saved.getByLabel("What-if combat speed for Megan (2A) in Giant's Keep 1")).toHaveValue('135');
  await expect(saved.locator('.speed-monster .monster-name')).toHaveText(['Bernard (2A)', 'Megan (2A)', 'Lushen #1', 'Veromos', 'Verdehile']);
  /* Reset hands the order back to the runes: the team stands as it moves at
     once, and only the what-if is kept. */
  await saved.getByRole('button', { name: 'Reset turn order' }).click();
  await expect(saved.locator('.speed-monster .monster-name')).toHaveText(moving);
  await expect(saved.getByRole('button', { name: 'Reset turn order' })).toBeDisabled();
  await saved.getByRole('button', { name: 'Save changes' }).click();
  await expect(line.locator('.speed-summary-name')).toHaveText(moving);
  await expect.poll(async () => page.evaluate(() => JSON.parse(window.localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning?.teams))
    .toEqual([{ content: 'giants', members: moving.map((name) => name === 'Megan (2A)'
      ? { masterId: '15931', whatIfCombatSpeed: 135 } : { masterId: { 'Bernard (2A)': '11533', 'Lushen #1': '13413', Veromos: '19215', Verdehile: '14712' }[name] }),
    orderStated: false, noSpeedTuning: false }]);
  /* Another preset of the same dungeon, with other monsters, is untouched by this one's tuning. */
  await expect(presetLine(dungeons, "Giant's Keep 2").locator('.speed-summary-name')).toHaveText(['Lushen #1', 'Lushen #2']);
});

test('an order stated for a team holds for every preset of its content with those monsters, and outlives them all', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  /* Giant's Keep 1 and 3 hold the same five monsters in other slots; Dragon's
     Lair 1 holds two of them, as Giant's Keep 4 does. */
  const twins = { ...withPresets, deck_list: [...withPresets.deck_list, deck(24, 103, [3, 6, 4, 1, 2]), deck(24, 104, [2, 1])] };
  await importAccount(page, twins, 'speed-twins.json');
  await openSpeedTuning(page);
  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  const moving = ['Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile', 'Megan (2A)'];
  const first = presetLine(dungeons, "Giant's Keep 1");
  const third = presetLine(dungeons, "Giant's Keep 3");
  await expect(first.locator('.speed-summary-name')).toHaveText(moving);
  await expect(third.locator('.speed-summary-name')).toHaveText(moving);

  /* Moved on one line, both lines follow; a smaller team of two of them, and the
     same two in another content, do not. */
  await first.click();
  const card = page.getByRole('dialog', { name: "Giant's Keep 1" });
  await card.getByRole('button', { name: 'Move Verdehile earlier' }).click();
  await card.getByRole('button', { name: 'Save changes' }).click();
  const stated = ['Bernard (2A)', 'Lushen #1', 'Verdehile', 'Veromos', 'Megan (2A)'];
  await expect(first.locator('.speed-summary-name')).toHaveText(stated);
  await expect(third.locator('.speed-summary-name')).toHaveText(stated);
  await expect(presetLine(dungeons, "Giant's Keep 4").locator('.speed-summary-name')).toHaveText(['Bernard (2A)', 'Megan (2A)']);
  await expect(presetLine(dungeons, "Dragon's Lair 1").locator('.speed-summary-name')).toHaveText(['Bernard (2A)', 'Megan (2A)']);

  /* Every preset of the team gone, and one rebuilt later under another number:
     the order is still the team's. */
  const rebuilt = { ...withPresets, deck_list: [...withPresets.deck_list.filter((entry: { deck_type: number; deck_seq: number }) => !(entry.deck_type === 24 && entry.deck_seq === 101)), deck(24, 105, [6, 3, 2, 4, 1])] };
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'speed-rebuilt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rebuilt)),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Replace data' }).click();
  await expect(page.getByText('speed-rebuilt.json · imported')).toBeVisible();
  await openSpeedTuning(page);
  await expect(presetLine(dungeons, "Giant's Keep 1")).toHaveCount(0);
  await expect(presetLine(dungeons, "Giant's Keep 5").locator('.speed-summary-name')).toHaveText(stated);
});

test('an order kept by preset before teams carries over to its team', async ({ page }) => {
  await freshWorkspace(page);
  await importAccount(page);
  /* As the former contract stored it: by preset id, monsters by unit id. */
  await page.evaluate(() => {
    const preferences = JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}');
    localStorage.setItem('jaswa-preferences', JSON.stringify({ ...preferences,
      speedTuning: { presets: { 'deck-24-101': { order: ['2', '1', '4', '6', '3'], whatIfs: { 2: 150 }, noSpeedTuning: false } } },
      updatedAt: new Date(Date.now() + 1000).toISOString() }));
  });
  await page.reload();
  await openSpeedTuning(page);
  const line = presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1");
  await expect(line.locator('.speed-summary-name')).toHaveText(['Megan (2A)', 'Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile']);
  await line.click();
  /* Its what-ifs were display speeds, which no combat speed stands in for: the order alone carries over. */
  await expect(page.getByLabel("What-if combat speed for Megan (2A) in Giant's Keep 1")).toHaveValue('');
});

test('a preset that holds fewer monsters than its content keeps the card\'s size', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  await presetLine(dungeons, "Giant's Keep 1").click();
  const full = page.getByRole('dialog', { name: "Giant's Keep 1" });
  const fullBox = await box(full.locator('.speed-team-editor'));
  await full.getByRole('button', { name: 'Close' }).click();
  await presetLine(dungeons, "Giant's Keep 2").click();
  const partial = page.getByRole('dialog', { name: "Giant's Keep 2" });
  await expect(partial.locator('.speed-slot-empty')).toHaveCount(3);
  await expect(partial.locator('.speed-slot-empty .speed-add-cell')).toHaveText(Array(3).fill('Empty in this preset'));
  expectSameHeight((await box(partial.locator('.speed-team-editor'))).height, fullBox.height);
  await partial.screenshot({ path: testInfo.outputPath('speed-team-partial.png') });
});

test('the preset\'s leader is read, marked and judged where it reaches', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });

  /* A dungeon lead in a dungeon counts. */
  const necropolis = presetLine(dungeons, 'Necropolis 1');
  await expect(necropolis.getByRole('img', { name: 'leader' })).toHaveCount(1);
  await necropolis.click();
  const card = page.getByRole('dialog', { name: 'Necropolis 1' });
  const verdehileLeads = card.getByRole('checkbox', { name: 'Verdehile leads Necropolis 1' });
  await expect(verdehileLeads).toBeChecked();
  await expect(verdehileLeads).toBeEnabled();
  await expect(card.getByRole('checkbox', { name: 'Veromos leads Necropolis 1' })).not.toBeChecked();
  const verdehileLead = card.locator('.speed-slot').filter({ has: page.getByRole('checkbox', { name: 'Verdehile leads Necropolis 1' }) })
    .locator('.speed-leader-skill');
  await expect(verdehileLead).toHaveText('SPD 28 % · Dungeon');
  await expect(verdehileLead).toHaveAttribute('data-state', 'chosen');
  await card.screenshot({ path: testInfo.outputPath('speed-leader-reaches.png') });
  await card.getByRole('button', { name: 'Close' }).click();

  /* An arena lead does not reach a dungeon, and says so in red. */
  await presetLine(dungeons, "Dragon's Lair 1").click();
  const lair = page.getByRole('dialog', { name: "Dragon's Lair 1" });
  const meganLead = lair.locator('.speed-slot').filter({ has: page.getByRole('checkbox', { name: "Megan (2A) leads Dragon's Lair 1" }) })
    .locator('.speed-leader-skill');
  await expect(meganLead).toHaveText('ATK 21 % · Arena');
  await expect(meganLead).toHaveAttribute('data-state', 'bad');
  /* An unchosen lead is as quiet as any other. */
  const bernardLead = lair.locator('.speed-slot').filter({ has: page.getByRole('checkbox', { name: "Bernard (2A) leads Dragon's Lair 1" }) })
    .locator('.speed-leader-skill');
  await expect(bernardLead).toHaveText('ATK 30 % · Wind');
  await expect(bernardLead).toHaveAttribute('data-state', 'idle');
});

test('with live sync off the leader is chosen here, saved into the preset, and kept', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const dungeons = page.getByRole('region', { name: 'Dungeons', exact: true });
  await presetLine(dungeons, 'Necropolis 1').click();
  const card = page.getByRole('dialog', { name: 'Necropolis 1' });
  const verdehile = card.getByRole('checkbox', { name: 'Verdehile leads Necropolis 1' });
  const veromos = card.getByRole('checkbox', { name: 'Veromos leads Necropolis 1' });
  const before = await card.locator('.speed-team-editor').boundingBox();
  await veromos.check();
  await expect(veromos).toBeChecked();
  await expect(verdehile).not.toBeChecked();
  expect(await card.locator('.speed-team-editor').boundingBox()).toEqual(before);
  await card.screenshot({ path: testInfo.outputPath('speed-leader-chosen.png') });
  await card.getByRole('button', { name: 'Save changes' }).click();
  await expect(card).toHaveCount(0);

  /* Written into the import, so a reload reads the new leader. */
  await page.reload();
  await openSpeedTuning(page);
  await presetLine(dungeons, 'Necropolis 1').click();
  await expect(veromos).toBeChecked();
  await expect(verdehile).not.toBeChecked();
  /* Taking the lead away leaves the preset with none. */
  await veromos.uncheck();
  await card.getByRole('button', { name: 'Save changes' }).click();
  await presetLine(dungeons, 'Necropolis 1').click();
  await expect(card.getByRole('checkbox', { checked: true })).toHaveCount(0);
});

test('under live sync the leader is only reported: the game owns it', async ({ page }) => {
  await page.route((url) => url.origin === 'http://127.0.0.1:37654' && (url.pathname === '/health' || url.pathname === '/profile'), (route) => route.fulfill({ status: 503, body: '' }));
  await freshWorkspace(page);
  await page.evaluate(() => {
    const preferences = JSON.parse(localStorage.getItem('jaswa-preferences') ?? '{}');
    localStorage.setItem('jaswa-preferences', JSON.stringify({ ...preferences, importRoute: 'direct', directImportMode: 'live',
      updatedAt: new Date(Date.now() + 1000).toISOString() }));
  });
  await page.reload();
  await importAccount(page);
  await openSpeedTuning(page);
  await presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), 'Necropolis 1').click();
  const card = page.getByRole('dialog', { name: 'Necropolis 1' });
  await expect(card.getByRole('checkbox', { name: 'Verdehile leads Necropolis 1' })).toBeChecked();
  await expect(card.getByRole('checkbox', { name: 'Verdehile leads Necropolis 1' })).toBeDisabled();
  await expect(card.getByRole('checkbox', { name: 'Veromos leads Necropolis 1' })).toBeDisabled();
});

test('arena presets face a worst-case enemy', async ({ page }, testInfo) => {
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);

  /* Above the columns the page states only what belongs to the account: the totem. */
  const basis = page.getByRole('region', { name: 'Sky Tribe Totem' });
  await expect(basis.locator('.speed-basis-level')).toHaveText('Level 20 of 20');
  await expect(basis.locator('.speed-basis-bonus')).toHaveText('+15 % of base speed');
  await expect(basis).not.toContainText('Speed buff');

  const arena = page.getByRole('region', { name: 'Arena', exact: true });
  await presetLine(arena, 'Arena Attack 1').click();
  const card = page.getByRole('dialog', { name: 'Arena Attack 1' });
  await expect(card.getByRole('heading', { name: 'Arena Attack 1' })).toBeVisible();
  await expect(card.locator('.speed-dungeon-facts')).toHaveCount(0);
  await expect(card.locator('.speed-slot')).toHaveCount(4);
  /* A first turn with no later one beside it is not spelled out. */
  await expect(card.getByRole('region', { name: 'Enemy cut in' }).locator('tbody tr')).toHaveText(['Worst caseLushen #2']);
  await expect(card.getByRole('region', { name: 'Enemy cut in' }).getByRole('img', { name: 'Can cut in before Megan (2A)' })).toBeVisible();
  /* Two copies at one combat speed tie on the bar; both name the field-position
     decision without suggesting a speed change. Megan is behind Lushen #2 as
     placed, but the worst-case enemy gets in before her, which is red. */
  await expect(card.locator('.speed-verdict:not([data-state="good"])')).toHaveCount(3);
  await expect(card.locator('.speed-slot').nth(1).locator('.speed-verdict')).toHaveText('Tied with Lushen #2. Position decides.');
  await expect(card.locator('.speed-slot').nth(2).locator('.speed-verdict')).toHaveText('Tied with Lushen #1. Position decides.');
  const megan = card.locator('.speed-slot').nth(3);
  /* Fifth on the field: the worst-case enemy's turn comes before Megan's and is counted. */
  await expect(megan.locator('.speed-verdict')).toHaveText('Worst-case enemy cuts in · moves 5th');
  await expect(megan.locator('.speed-verdict')).toHaveAttribute('data-state', 'bad');
  /* Behind Lushen #2 she is always behind the worst case too, which is level
     with the opener: no combat speed holds her place, so she has no range. */
  await expect(megan.locator('.speed-slot-range')).toHaveText('—');
  const tiedBox = await box(card.locator('.speed-team-editor'));
  await card.screenshot({ path: testInfo.outputPath('speed-arena-tied.png') });
  const tiedWhatIf = card.getByLabel('What-if combat speed for Lushen #2 in Arena Attack 1');
  await tiedWhatIf.fill('1');
  await expect(card.locator('.speed-slot').nth(1).locator('.speed-verdict')).not.toContainText('Tied with');
  expectSameHeight((await box(card.locator('.speed-team-editor'))).height, tiedBox.height);
  await card.screenshot({ path: testInfo.outputPath('speed-arena-tie-broken.png') });
  /* Unsaved, a what-if leaves with the overlay. */
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(window.localStorage.getItem('jaswa-preferences') ?? '{}').speedTuning?.teams ?? []))
    .toEqual([]);

  const first = presetLine(arena, 'Arena Attack 1');
  await expect(first.locator('.speed-summary-state')).toHaveText('Tied · position decides · Enemy can cut in');
  await expect(first.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  /* A lone monster always opens: attacking, it wins the tie with an enemy level
     with it; defending, the enemy stands one combat speed under it. */
  for (const name of ['Arena Attack 2', 'Arena Defense']) {
    await expect(presetLine(arena, name).locator('.speed-summary-state')).toHaveText('Turn order holds');
    await expect(presetLine(arena, name).locator('.speed-summary-mark')).toHaveAttribute('data-state', 'good');
  }
  await page.screenshot({ path: testInfo.outputPath('speed-arena.png'), fullPage: true });
});

test('Siege Battle and World Guild Battle face the same worst-case enemy as arena', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  await importAccount(page, { ...withPresets, deck_list: [...withPresets.deck_list, deck(22, 1, [4, 5, 2]), deck(2, 1, [4, 5, 2])] }, 'speed-siege.json');
  await openSpeedTuning(page);

  const other = page.getByRole('region', { name: 'Other presets', exact: true });
  /* The same three monsters meet the same enemy in either guild battle. */
  const worldGuild = presetLine(other, 'World Guild Battle 1');
  await expect(worldGuild.locator('.speed-summary-state')).toHaveText('Tied · position decides · Enemy can cut in');
  await expect(worldGuild.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  const line = presetLine(other, 'Siege Battle 1');
  await expect(line.locator('.speed-summary-state')).toHaveText('Tied · position decides · Enemy can cut in');
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  await page.screenshot({ path: testInfo.outputPath('speed-siege-page.png'), fullPage: true });

  await line.click();
  const card = page.getByRole('dialog', { name: 'Siege Battle 1' });
  await expect(card.locator('.speed-slot')).toHaveCount(3);
  const enemy = card.getByRole('region', { name: 'Enemy cut in' });
  await expect(enemy.getByRole('columnheader', { name: 'Enemy', exact: true })).toBeVisible();
  await expect(enemy.locator('tbody tr')).toHaveText(['Worst caseLushen #2']);
  await expect(enemy.getByRole('img', { name: 'Can cut in before Megan (2A)' })).toBeVisible();
  /* Level with the Lushens, the enemy waits out their tie as the attacker's and gets in before Megan. */
  const megan = card.locator('.speed-slot').nth(2);
  await expect(megan.locator('.speed-verdict')).toHaveText('Worst-case enemy cuts in · moves 4th');
  await expect(megan.locator('.speed-verdict')).toHaveAttribute('data-state', 'bad');
  await card.screenshot({ path: testInfo.outputPath('speed-siege-team.png') });

  /* The Ticks view opens on the same worst case. */
  await card.getByRole('button', { name: 'Ticks' }).click();
  const ticks = page.locator('.speed-turn-dialog');
  await expect(ticks.getByRole('button', { name: 'Worst-case enemy' })).toHaveAttribute('aria-pressed', 'true');
  await expect(ticks.locator('.speed-lanes[data-active] .speed-lane-row[data-enemy] .speed-lane-name')).toHaveText(['Enemy']);
  await page.screenshot({ path: testInfo.outputPath('speed-siege-ticks.png') });
});

test('a joint attack names the boost the pulled ally brings on the puller\'s tag', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  /* Raoq (2A) opens with Team Up and pulls Verdehile, whose Boiling Blood
     fires on the joint attack: the boost happens on Raoq's turn. */
  const raoq = { ...base.unit_list[3], unit_id: 7, unit_master_id: 11032, attribute: 2, spd: 130, runes: [], skills: [[2067, 1], [2072, 1], [2077, 1]] };
  await importAccount(page, {
    ...base,
    unit_list: [...base.unit_list, raoq],
    deck_list: [deck(24, 101, [7, 3, 6, 0, 0])],
  });
  await openSpeedTuning(page);
  await presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1").click();
  const draft = page.getByRole('dialog', { name: "Giant's Keep 1" });
  const slots = draft.locator('.speed-slot');
  await expect(slots.locator('.speed-monster .monster-name')).toHaveText(['Raoq (2A)', 'Veromos', 'Verdehile']);
  await expect(slots.nth(0).locator('.speed-boost-tag')).toHaveText('+40 % ATB via Verdehile');
  /* Verdehile's own tag still says what his own turns do. */
  await expect(slots.nth(2).locator('.speed-boost-tag')).toHaveText('+40 % ATB');
  await draft.screenshot({ path: testInfo.outputPath('speed-joint-attack.png') });
});

test('a boost to one ally names who gets it: the lowest bar, as auto battle sends it', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  /* Konamiya, whose Resurge fills one ally's bar, moves first: the others'
     bars stand near full, and Veromos, the slowest, is the lowest. */
  const konamiya = { ...base.unit_list[3], unit_id: 7, unit_master_id: 10911, attribute: 1, spd: 109, runes: [], skills: [[1901, 9], [1906, 3], [1911, 6]] };
  await importAccount(page, {
    ...base,
    unit_list: [...base.unit_list, konamiya],
    deck_list: [deck(24, 101, [7, 4, 5, 6, 0])],
  });
  await openSpeedTuning(page);
  await presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1").click();
  const draft = page.getByRole('dialog', { name: "Giant's Keep 1" });
  /* Konamiya's Resurge sends Veromos second, so the team opens in that order;
     the Lushens are placed before Veromos, as the preset's slots have them. */
  await expect(draft.locator('.speed-monster .monster-name')).toHaveText(['Konamiya', 'Veromos', 'Lushen #1', 'Lushen #2']);
  for (let step = 0; step < 2; step += 1) await draft.getByRole('button', { name: 'Move Veromos later' }).click();
  await expect(draft.locator('.speed-monster .monster-name')).toHaveText(['Konamiya', 'Lushen #1', 'Lushen #2', 'Veromos']);
  const caster = draft.locator('.speed-slot').first();
  const slotBox = await box(caster);
  await draft.screenshot({ path: testInfo.outputPath('speed-one-ally-before.png') });
  await expect(caster.locator('.speed-boost-tag')).toHaveText('+100 % ATB → Veromos');
  /* No longer "not counted": a full bar is a number. */
  await expect(caster.getByRole('img', { name: /Konamiya — Resurge: \+100 % attack bar to the ally with the lowest attack bar/ })).toHaveCount(1);
  /* Every place a verdict states is a numbered turn in the view Ticks opens
     on — the worst stage, where enemy turns are counted too. */
  const verdicts = draft.locator('.speed-verdict');
  const placesMatchTicks = async (shot: string) => {
    await draft.getByRole('button', { name: 'Ticks' }).click();
    const lanes = page.locator('.speed-lanes[data-active="true"]');
    await expect(lanes).toHaveCount(1);
    const names = await draft.locator('.speed-monster .monster-name').allTextContents();
    for (const [at, name] of names.entries()) {
      const places = [...(await verdicts.nth(at).textContent() ?? '').matchAll(/(\d+)(?:st|nd|rd|th)/g)].map((match) => match[1]);
      /* A tie names no place: field position decides it. */
      if (places.length === 0) continue;
      const lane = lanes.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
      for (const place of places) await expect(lane.getByRole('cell', { name: new RegExp(`: turn ${place} at `) })).toHaveCount(1);
    }
    await page.screenshot({ path: testInfo.outputPath(shot) });
    await page.keyboard.press('Escape');
    await expect(lanes).toHaveCount(0);
  };
  /* Stage 2's enemy moves before the whole team, and is counted: Konamiya, the
     team's first mover, is not first on the field. */
  await expect(verdicts.first()).not.toContainText('moves 1st');
  await placesMatchTicks('speed-one-ally-ticks-enemy.png');

  /* Behind both Lushens, Konamiya fills the one that moved last: its bar has
     had the fewest ticks since it emptied. */
  await draft.getByLabel("What-if combat speed for Konamiya in Giant's Keep 1").fill('117');
  await expect(caster.locator('.speed-boost-tag')).toHaveText('+100 % ATB → Lushen #2');
  expectSameHeight((await box(caster)).height, slotBox.height);
  await draft.screenshot({ path: testInfo.outputPath('speed-one-ally-after.png') });

  /* Fast enough to keep every enemy out, and filled straight after its own
     turn, Lushen #2 moves again before Veromos has moved at all. */
  await draft.getByLabel("What-if combat speed for Lushen #1 in Giant's Keep 1").fill('276');
  await draft.getByLabel("What-if combat speed for Lushen #2 in Giant's Keep 1").fill('266');
  await draft.getByLabel("What-if combat speed for Konamiya in Giant's Keep 1").fill('257');
  await draft.getByLabel("What-if combat speed for Veromos in Giant's Keep 1").fill('215');
  await expect(verdicts.nth(2)).toContainText('moves 2nd and 4th');
  await expect(verdicts.nth(3)).toContainText('moves 5th');
  await draft.screenshot({ path: testInfo.outputPath('speed-one-ally-twice.png') });
  await placesMatchTicks('speed-one-ally-ticks-twice.png');
});

test('the Ticks view draws every boost as the jump it makes, named for whoever gave it', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  /* Bernard's Tailwind fills every other bar by 34.5 % and buffs the team. */
  await importAccount(page, { ...base, deck_list: [deck(24, 101, [1, 4, 5, 6, 0])] });
  await openSpeedTuning(page);
  await presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1").click();
  const draft = page.getByRole('dialog', { name: "Giant's Keep 1" });
  await draft.getByRole('button', { name: 'Ticks' }).click();
  const lanes = page.locator('.speed-lanes[data-active="true"]');
  await expect(lanes).toHaveCount(1);
  const lane = (name: string) => lanes.getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${name}`) }) });
  await page.screenshot({ path: testInfo.outputPath('speed-ticks-boosts.png') });

  await expect(lane('Veromos').locator('.speed-lane-boost title').first()).toHaveText(/^\+34\.5 % attack bar from Bernard/);
  await expect(lane('Bernard').locator('.speed-lane-boost title', { hasText: 'from Bernard' })).toHaveCount(0);
  /* The buff is not drawn, but a cell under it says so to a screen reader. */
  await expect(lane('Veromos').getByRole('cell', { name: /under speed buff/ }).first()).toBeAttached();
  await expect(lanes.locator('.speed-lane-row[data-enemy] .speed-lane-boost')).toHaveCount(0);
});

test("typing the last what-if in Giant's Keep keeps every keystroke responsive", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshWorkspace(page);
  const species = [
    [25613, 3, 104], [13911, 1, 103], [24811, 1, 105], [25711, 1, 102], [32613, 3, 101],
  ];
  await keepSpeedOrder(page, 'giants', species.map(([masterId]) => masterId));
  await importAccount(page, {
    ...base,
    unit_list: species.map(([unit_master_id, attribute, spd], at) => ({
      ...base.unit_list[1], unit_id: at + 1, unit_master_id, attribute, spd,
      skills: unit_master_id === 32613 ? [[22013, 2]] : [],
    })),
    deck_list: [deck(24, 101, [1, 2, 3, 4, 5], { leader_unit_id: 3 })],
  });
  await openSpeedTuning(page);
  await presetLine(page, "Giant's Keep 1").click();
  const draft = page.getByRole('dialog', { name: "Giant's Keep 1" });
  const fields = draft.getByRole('textbox', { name: /^What-if combat speed for/ });
  await expect(fields.nth(4)).toHaveAccessibleName(/Vermilion Bird Dancer/);
  for (const field of await fields.all()) await expect(field).toHaveValue('');
  await expect(draft.locator('.speed-slot-range').first()).toHaveText('169+');
  const slots = await draft.locator('.speed-slot').all();
  const before = await Promise.all(slots.map(box));
  await draft.screenshot({ path: testInfo.outputPath('speed-what-if-empty.png') });
  for (const [index, speed] of ['224', '200', '199', '170'].entries()) await fields.nth(index).fill(speed);

  const last = fields.nth(4);
  const frameTimes: number[] = [];
  for (const key of '200') {
    const elapsed = await keyToNextFrame(last, key);
    frameTimes.push(Math.round(elapsed));
    expect(elapsed, `time to render after typing ${key}`).toBeLessThan(1000);
  }
  await testInfo.attach('milliseconds to the next frame after each digit', {
    body: JSON.stringify(frameTimes), contentType: 'application/json',
  });
  await expect(last).toHaveValue('200');
  await expect(slots[4].locator('.speed-verdict')).toContainText('needs exactly 169 combat speed');
  expect(await Promise.all(slots.map(box))).toEqual(before);
  await draft.screenshot({ path: testInfo.outputPath('speed-what-if-full.png') });

  for (const field of await fields.all()) await field.fill('999');
  await expect(draft.locator('.speed-slot-range')).toHaveText(['—', '—', '—', '—', '169 – 998']);
  expect(await Promise.all(slots.map(box))).toEqual(before);
});

test('a slow search under two Leos yields to the next edit', async ({ page }) => {
  await freshWorkspace(page);
  const species = [[16613, 3, 99], [11533, 3, 111], [13413, 3, 103], [19215, 5, 100], [16613, 3, 99]];
  await keepSpeedOrder(page, 'unnamed', species.map(([masterId]) => masterId));
  await importAccount(page, {
    ...base,
    unit_list: species.map(([unit_master_id, attribute, spd], at) => ({
      ...base.unit_list[1], unit_id: at + 1, unit_master_id, attribute, spd,
      skills: unit_master_id === 16613 ? [[7813, 1]] : [],
    })),
    deck_list: [deck(99, 1, [1, 2, 3, 4, 5])],
  });
  await openSpeedTuning(page);
  await presetLine(page, 'Preset 99 · 1').click();
  const draft = page.getByRole('dialog', { name: 'Preset 99 · 1' });
  const fields = draft.getByRole('textbox', { name: /^What-if combat speed for/ });
  const last = fields.last();
  await expect(last).toHaveAccessibleName(/Leo #2/);
  for (const [index, speed] of ['999', '1', '1', '1'].entries()) await fields.nth(index).fill(speed);
  expect(await keyToNextFrame(last, '1')).toBeLessThan(1000);
  await last.fill('150');
  await fields.nth(2).fill('200');
  await expect(draft.locator('.speed-slot-range')).toHaveText(['114+', '201+', '—', '151 – 199', '—']);
});

test('each slot states the combat speeds that hold it, and a what-if is selected rather than dragged', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await freshWorkspace(page);
  await importAccount(page);
  await openSpeedTuning(page);
  const line = presetLine(page.getByRole('region', { name: 'Dungeons', exact: true }), "Giant's Keep 1");
  await line.click();
  const draft = page.getByRole('dialog', { name: "Giant's Keep 1" });
  /* Megan, first in the preset's slots, opens last: the order the team moves in. */
  await expect(draft.getByRole('button', { name: 'Move Megan (2A) later' })).toBeDisabled();
  await expect(draft.locator('.speed-monster .monster-name')).toHaveText(['Bernard (2A)', 'Lushen #1', 'Veromos', 'Verdehile', 'Megan (2A)']);
  /* What a booster's turn hands the next one hangs on the line below it, and takes no room. */
  const bernard = draft.locator('.speed-slot').first();
  const slotBox = await box(bernard);
  /* Only the attack bar it hands the whole team: a speed buff is not a push from one turn to the next. */
  await expect(bernard.locator('.speed-boost-tag')).toHaveText('+34.5 % ATB');
  expectSameHeight((await box(bernard)).height, slotBox.height);

  /* In order, every first turn is in its place; stage 2's enemy getting in
     before the last three is what is red. Each range puts its monster between
     the ones placed beside it, at the combat speeds they have now, with no
     enemy turn before it: the first is open above, as nobody is placed before
     it, but must open ahead of stage 2's fastest enemy; Veromos holds off stage
     2 only at 118; Verdehile and Megan cannot between their neighbours. */
  await expect(draft.locator('.speed-verdict[data-state="bad"]')).toHaveCount(3);
  const ranges = draft.locator('.speed-slot-range');
  await expect(ranges).toHaveText(['169+', '119 – 169', '118 – 118', '—', '—']);

  /* Out of order, both monsters out of their places are red: Verdehile, below,
     moving first, and Megan, above, moving after it. */
  await draft.getByRole('button', { name: 'Move Megan (2A) earlier' }).click();
  const meganVerdict = draft.locator('.speed-slot').filter({ hasText: 'Megan (2A)' }).locator('.speed-verdict');
  const verdehileVerdict = draft.locator('.speed-slot').filter({ hasText: 'Verdehile' }).locator('.speed-verdict');
  await expect(meganVerdict).toHaveAttribute('data-state', 'bad');
  await expect(meganVerdict).toHaveText(/^Too slow/);
  await expect(verdehileVerdict).toHaveAttribute('data-state', 'bad');
  await expect(verdehileVerdict).toHaveText(/^Too fast/);
  await draft.getByRole('button', { name: 'Move Megan (2A) later' }).click();

  /* Pressing in a what-if and moving selects its digits; the slot stays put. */
  const whatIf = draft.getByLabel("What-if combat speed for Lushen #1 in Giant's Keep 1");
  await whatIf.fill('123');
  const field = await box(whatIf);
  await page.mouse.move(field.x + field.width - 4, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(field.x + 4, field.y + field.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  await expect(draft.locator('.speed-slot[data-dragging]')).toHaveCount(0);
  expect(await whatIf.evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!)).toBeGreaterThan(0);
  await whatIf.fill('');

  /* On the page the preset in order still fails, on the stage it is cut in at. */
  await draft.getByRole('button', { name: 'Save changes' }).click();
  await expect(line.locator('.speed-summary-state')).toHaveText('Enemy can cut in (stage 2)');
  await expect(line.locator('.speed-summary-mark')).toHaveAttribute('data-state', 'bad');
  await line.screenshot({ path: testInfo.outputPath('speed-line-in-order.png') });
});
