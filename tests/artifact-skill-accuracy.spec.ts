import { expect, test } from './test-fixtures';
import type { Page } from './test-fixtures';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Skill Accuracy from an engraved artifact is named under *Leads and bonuses*
 * and counted into ACC for the one skill ticked (`artifact-skill-accuracy.ts`),
 * and a team's overlay leads
 * to its preset on Presets. The speed fixture's leaders are described in
 * `team-leads.spec.ts`; copy 1 carries a type artifact with `[Skill 2]` and
 * `[Skill 3] Accuracy`, copy 3 none.
 */
const fixture = fileURLToPath(new URL('./fixtures/speed-account.json', import.meta.url));
const deck = (type: number, seq: number, members: number[], leader: number) =>
  ({ deck_type: type, deck_seq: seq, unit_id_list: members, leader_unit_id: leader, equip: null });

async function open(page: Page, withArtifact = true, replacing = false) {
  const source = JSON.parse(readFileSync(fixture, 'utf8'));
  source.deck_list = [deck(3, 1, [1, 3, 0, 0, 0, 0], 1), deck(3, 2, [2, 6, 0, 0, 0, 0], 2), deck(3, 3, [6, 4, 0, 0, 0, 0], 6)];
  /* Six stars, as the game asks before a monster takes artifacts. */
  const unit = source.unit_list.find((entry: { unit_id: number }) => entry.unit_id === 1);
  unit.class = 6;
  if (withArtifact) {
    unit.artifacts = [{ rid: 7001, type: 2, attribute: 0, unit_style: 1, natural_rank: 5, level: 15, locked: 0,
      pri_effect: [101, 160], occupied_id: 1,
      sec_effects: [[409, 5, 0, 0, 0], [408, 6, 1, 0, 0], [219, 4, 1, 0, 0], [223, 16, 1, 0, 0]] }];
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.evaluate(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  await page.reload();
  await expect(page.getByText('Preparing your local workspace…')).toBeHidden();
  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles({
    name: 'artifact-accuracy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)),
  });
  if (replacing) await page.getByRole('button', { name: 'Replace data', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Rune Optimization', exact: true }).click();
}

const accuracyLines = (scope: ReturnType<Page['locator']>) => scope.locator('.overlay-team-lead[data-source="artifact"]');

/* The boxes' quiet heading: `Incl.` directly over `ACC`, the lower word on the
   block heading's line, both centred on the boxes, and the heading a line high. */
async function expectCaptionOverBoxes(heading: ReturnType<Page['locator']>, head: ReturnType<Page['locator']>,
  scope: ReturnType<Page['locator']>) {
  const words = head.locator('.lead-accuracy-caption > span > span');
  await expect(words).toHaveText(['Incl.', 'ACC']);
  const [title, upper, lower, box] = await Promise.all([heading.boundingBox(), words.nth(0).boundingBox(),
    words.nth(1).boundingBox(), accuracyLines(scope).first().getByRole('checkbox').boundingBox()]);
  expect(title && upper && lower && box).toBeTruthy();
  if (!title || !upper || !lower || !box) return;
  const centre = (rect: { x: number; width: number }) => rect.x + rect.width / 2;
  expect(upper.y + upper.height).toBeLessThanOrEqual(lower.y + 1);
  expect(Math.abs(lower.y + lower.height - (title.y + title.height))).toBeLessThan(4);
  expect(Math.abs(centre(upper) - centre(box))).toBeLessThan(1.5);
  expect(Math.abs(centre(lower) - centre(box))).toBeLessThan(1.5);
}
const optimizationHead = (page: Page) =>
  page.getByRole('region', { name: 'Requirements for this calculation' }).locator('.rune-optimization-leads-head');
const optimizationCaption = (page: Page) => [optimizationHead(page).locator('.filter-label'), optimizationHead(page)] as const;
const overlayCaption = (dialog: ReturnType<Page['locator']>) => {
  const head = dialog.locator('.overlay-block-head').filter({ hasText: 'Leads and bonuses' });
  return [head.locator('.overlay-block-title'), head] as const;
};

test('a skill Accuracy line is named under the leads, in their columns, and counted nowhere unticked', async ({ page }, testInfo) => {
  await open(page);
  await page.getByLabel('Preset', { exact: true }).selectOption('deck-3-1');
  await page.getByLabel('Monster', { exact: true }).selectOption('1');
  const fight = page.getByRole('region', { name: 'Requirements for this calculation' }).locator('.rune-optimization-fight');
  const leads = fight.getByRole('list', { name: 'Leads and bonuses' });
  /* Under the three leads, by skill, with the artifact's mark where a face stands. */
  await expect(leads.getByRole('listitem')).toHaveText(['ATK30%', 'ATK21%', 'HP33%', 'ACC (S2)+6%', 'ACC (S3)+5%']);
  /* The game's artwork where it was fetched, the drawn mark where it was not. */
  await expect(accuracyLines(fight).locator(':is(.artifact-emblem, .artifact-glyph)')).toHaveCount(2);
  await expect(accuracyLines(fight).first()).toHaveAttribute('title', /Tick to count it in ACC/);
  await expect(accuracyLines(fight).getByRole('checkbox')).toHaveCount(2);
  for (const box of await accuracyLines(fight).getByRole('checkbox').all()) await expect(box).not.toBeChecked();
  /* One column line for faces, stats and figures alike. */
  const columns = await leads.getByRole('listitem').evaluateAll((lines) => lines.map((line) =>
    [...line.children].slice(0, 3).map((cell) => Math.round(cell.getBoundingClientRect().x))));
  expect(new Set(columns.map((line) => line.join(','))).size).toBe(1);
  await expectCaptionOverBoxes(...optimizationCaption(page), fight);
  const headWith = await optimizationHead(page).boundingBox();
  const fightWith = await fight.boundingBox();
  await page.screenshot({ path: testInfo.outputPath('optimization-accuracy.png') });

  /* The monster overlay's preset reads the same lines, and the ACC range names no artifact. */
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('list', { name: 'Leads and bonuses' }).getByRole('listitem'))
    .toHaveText(['ATK30%', 'ATK21%', 'HP33%', 'ACC (S2)+6%', 'ACC (S3)+5%']);
  await expect(dialog.locator('.stat-range[data-figure="acc"]').getByTitle(/Skill/)).toHaveCount(0);
  await expectCaptionOverBoxes(...overlayCaption(dialog), dialog);
  /* Its heading stays on the line of the headings beside it, whose notes are empty. */
  const headingTops = await dialog.locator('.overlay-block-title').filter({ hasText: /^(Settings|Leads and bonuses)$/ })
    .evaluateAll((titles) => titles.map((title) => Math.round(title.getBoundingClientRect().top)));
  expect(headingTops).toHaveLength(2);
  expect(new Set(headingTops).size).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('overlay-accuracy.png') });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  /* Scenario's typed leads keep their fields, with the artifact's lines beneath. */
  await page.getByLabel('Preset', { exact: true }).selectOption('scenario');
  await page.getByLabel('Monster', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();
  await expect(dialog.getByRole('group', { name: 'Leads and bonuses' }).getByRole('spinbutton')).toHaveCount(4);
  await expect(dialog.getByRole('list', { name: 'Artifact skill accuracy' }).getByRole('listitem'))
    .toHaveText(['ACC (S2)+6%', 'ACC (S3)+5%']);
  await expectCaptionOverBoxes(...overlayCaption(dialog), dialog);
  await page.screenshot({ path: testInfo.outputPath('scenario-accuracy.png') });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  /* A copy without such an artifact adds no line. */
  await page.getByLabel('Preset', { exact: true }).selectOption('deck-3-1');
  await page.getByLabel('Monster', { exact: true }).selectOption('3');
  await expect(fight.getByRole('list', { name: 'Leads and bonuses' }).getByRole('listitem')).toHaveCount(3);
  await expect(accuracyLines(fight)).toHaveCount(0);
  await expect(optimizationHead(page).locator('.lead-accuracy-caption')).toHaveCount(0);
  /* Without the caption the heading, and everything below its top, stands where it stood. */
  expect(await optimizationHead(page).boundingBox()).toEqual(headWith);
  expect((await fight.boundingBox())?.y).toBe(fightWith?.y);
});

test('the ACC figure is the same with and without an unticked skill Accuracy artifact', async ({ page }) => {
  const accText = async () => {
    await page.getByLabel('Preset', { exact: true }).selectOption('deck-3-1');
    await page.getByLabel('Monster', { exact: true }).selectOption('1');
    return page.getByRole('region', { name: 'Requirements for this calculation' })
      .locator('.stat-range[data-figure="acc"]').innerText();
  };
  await open(page, false);
  const without = await accText();
  await open(page, true, true);
  expect(await accText()).toBe(without);
});

const accRange = (scope: ReturnType<Page['locator']>) => scope.locator('.stat-range[data-figure="acc"]');
const rowBoxes = (scope: ReturnType<Page['locator']>) => scope.locator('.overlay-team-lead').evaluateAll((rows) =>
  rows.map((row) => { const box = row.getBoundingClientRect(); return [box.x, box.y, box.width, box.height].map(Math.round).join(','); }));

test('ticking a skill counts its Accuracy into ACC, one skill at a time, and moves nothing', async ({ page }, testInfo) => {
  await open(page);
  await page.getByLabel('Preset', { exact: true }).selectOption('deck-3-1');
  await page.getByLabel('Monster', { exact: true }).selectOption('1');
  const requirements = page.getByRole('region', { name: 'Requirements for this calculation' });
  const fight = requirements.locator('.rune-optimization-fight');
  const s2 = fight.getByRole('checkbox', { name: 'Count Skill 2 Accuracy +6% in ACC' });
  const s3 = fight.getByRole('checkbox', { name: 'Count Skill 3 Accuracy +5% in ACC' });
  const before = await rowBoxes(fight);
  const page0 = await page.locator('main').boundingBox();
  await page.screenshot({ path: testInfo.outputPath('before-tick.png') });

  await s2.check();
  await expect(s2).toBeChecked();
  await expect(accRange(requirements).getByTitle('Skill 2 Accuracy from the type artifact +6%.')).toHaveCount(1);
  await expect(accuracyLines(fight).nth(0)).toHaveAttribute('title', /Counted in ACC/);
  expect(await rowBoxes(fight)).toEqual(before);
  expect(await page.locator('main').boundingBox()).toEqual(page0);
  await page.screenshot({ path: testInfo.outputPath('s2-ticked.png') });

  /* Ticking another skill moves the tick there. */
  await s3.check();
  await expect(s3).toBeChecked();
  await expect(s2).not.toBeChecked();
  await expect(accRange(requirements).getByTitle('Skill 3 Accuracy from the type artifact +5%.')).toHaveCount(1);
  expect(await rowBoxes(fight)).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath('s3-ticked.png') });

  /* Ticking the counted one again counts none. */
  await s3.uncheck();
  await expect(accuracyLines(fight).getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(accRange(requirements).getByTitle(/Skill/)).toHaveCount(0);

  /* The profile's tick is saved, and Rune Optimization starts from it. */
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const profileS2 = dialog.getByRole('checkbox', { name: 'Count Skill 2 Accuracy +6% in ACC' });
  await expect(profileS2).not.toBeChecked();
  await profileS2.check();
  await expect(dialog.locator('.stat-range[data-figure="acc"]').getByTitle('Skill 2 Accuracy from the type artifact +6%.')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('overlay-s2-ticked.png') });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel('Monster', { exact: true }).selectOption('3');
  await page.getByLabel('Monster', { exact: true }).selectOption('1');
  await expect(s2).toBeChecked();
  await page.getByRole('button', { name: 'Open profile', exact: true }).click();
  await expect(profileS2).toBeChecked();
});

test("a team's Edit preset leaves the overlay for Presets, with its preset chosen", async ({ page }, testInfo) => {
  await open(page);
  /* Another preset is the one chosen across the program, so Presets showing
     Rift Raid 3 afterwards is the button's doing. */
  await page.getByLabel('Preset', { exact: true }).selectOption('deck-3-1');
  await page.getByRole('navigation').getByRole('button', { name: 'Speed Tuning', exact: true }).click();
  await page.getByRole('button', { name: /^Rift Raid 3: / }).click();
  const card = page.getByRole('dialog', { name: 'Rift Raid 3' });
  const edit = card.getByRole('button', { name: 'Edit preset', exact: true });
  await expect(edit).toBeEnabled();
  /* At the far edge of the facts' row, in the quiet compact box. */
  const [editBox, bodyBox] = await Promise.all([edit.boundingBox(), card.locator('.overlay-body').boundingBox()]);
  expect(editBox && bodyBox && Math.abs(editBox.x + editBox.width - (bodyBox.x + bodyBox.width))).toBeLessThan(40);
  await page.screenshot({ path: testInfo.outputPath('speed-overlay-edit-preset.png') });

  await edit.click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Presets', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Preset', exact: true })).toHaveText(/^Rift Raid 3: /);
  await page.screenshot({ path: testInfo.outputPath('presets-after-edit.png') });
});
