/**
 * Current quality contract: whole-slot quality allowances, one drop-grade mix,
 * and the same rune body at every selling checkpoint. Pass --funnel to report
 * how many reach Keep after both Power-up checks at each policy combination.
 */
import assert from 'node:assert/strict';
import { defaultRuneRoles, withRefreshedMetrics } from '../app/domain/profiles/rune-roles.ts';
import { defaultRunePotentialSettings } from '../app/domain/profiles/preference-defaults.ts';
import { ordinarySample } from '../app/domain/runes/cleanup/rune-cleanup-model.ts';
import {
  calculatedRuneVerdict, chanceThresholds, qualityAllowances, readingAllowance, runeAdvice,
} from '../app/domain/runes/cleanup/rune-cleanup-advice.ts';
import { slotMainProperties } from '../app/domain/runes/rune-properties.ts';

/* This holds the quality gates themselves; the user's speed exception is checked separately. */
const qualitySettings = { ...defaultRunePotentialSettings, neverSellPreGrindSpeed: false, intangibleRunes: 1 };
const reportFunnel = process.argv.includes('--funnel');
const funnelRuns = 512;

const base = new Map([
  ['Attack type', { hp: 9708, atk: 808, def: 568, spd: 105, criRate: 18, criDmg: 50, res: 15, acc: 4 }],
  ['Support type', { hp: 10856, atk: 639, def: 648, spd: 104, criRate: 15, criDmg: 50, res: 18, acc: 3 }],
  ['Defence type', { hp: 10280, atk: 595, def: 749, spd: 103, criRate: 16, criDmg: 50, res: 17, acc: 5 }],
  ['HP type', { hp: 11836, atk: 653, def: 592, spd: 104, criRate: 16, criDmg: 50, res: 18, acc: 4 }],
]);
assert.deepEqual(qualityAllowances, [0.15, 0.08, 0.04, 0.016, 0.008]);
const strict = { ...qualitySettings, runeQuality: 5, acceptedRunes: 5, intangibleRunes: 4 };
assert.equal(readingAllowance(strict, 'acceptable', false), 4_400);
assert.equal(readingAllowance(strict, 'acceptable', true), 15_400);
base.set('No type', { hp: 10404, atk: 720, def: 608, spd: 104, criRate: 17, criDmg: 50, res: 17, acc: 4 });
const roles = defaultRuneRoles();
const population = [];
const checkpoints = [];
for (const slot of [1, 2, 3, 4, 5, 6]) {
  const bodies = [0, 9, 12].map((level) => ordinarySample(slot, 6, 672, level, 'drop', 50_000));
  const counts = { Rare: 0, Hero: 0, Legend: 0 };
  for (let at = 0; at < bodies[0].length; at += 1) {
    const initial = bodies[0][at];
    counts[initial.rarity] += 1;
    for (const checkpoint of bodies.slice(1)) {
      const rune = checkpoint[at];
      assert.equal(rune.mainStatId, initial.mainStatId);
      assert.equal(rune.rarity, initial.rarity);
      assert.equal(rune.setName, initial.setName);
      assert.equal(rune.prefixStatId, initial.prefixStatId);
      assert.equal(rune.prefixValue, initial.prefixValue);
      assert.ok(initial.subProperties.every((line, index) => rune.subProperties[index].statId === line.statId));
    }
  }
  assert.equal(counts.Legend, 168);
  assert.equal(counts.Hero, slot % 2 === 1 ? 504 : 336);
  assert.equal(counts.Rare, slot % 2 === 1 ? 0 : 168);
  const mainCounts = slotMainProperties[slot].map((main) => bodies[0].filter((rune) => rune.mainStatId === main).length);
  assert.equal(Math.max(...mainCounts), Math.min(...mainCounts));
  population.push(...bodies.flatMap((runes) => runes.slice(0, 8)));
  checkpoints.push(bodies);
}
/* A slot with a choice of main keeps about the share of its drops a fixed slot does
   (§9.1). Comparing a rune only with its own main kept the allowance of each main,
   which on slots 2, 4 and 6 was a quarter of what slots 1, 3 and 5 kept. Unusable
   mains never pass, so the choice slots may sit a little lower, never far. */
for (const [index, qualityShare] of qualityAllowances.entries()) {
  const runeQuality = index + 1;
  const settings = reportFunnel ? {
    ...defaultRunePotentialSettings, runeQuality,
    neverSellPreGrindSpeed: false, neverSellPotentialValue: false,
    neverSellEngravedPlacements: false, neverSellReappTargets: false,
  } : { ...qualitySettings, runeQuality };
  const shares = [];
  const survivors = [];
  for (const stages of checkpoints) {
    const [birth, nine, twelve] = stages;
    const advice = await runeAdvice(reportFunnel ? stages.flat() : twelve, roles, settings, base,
      undefined, reportFunnel ? { candidateRuns: funnelRuns } : undefined);
    const keepers = twelve.filter(({ id }) => calculatedRuneVerdict(advice.get(id)) === 'keep');
    shares.push(keepers.length / twelve.length);
    if (reportFunnel) {
      // The sampled union chance is shared by all five policy stops. At +12 a Keep is certain.
      const chance = ({ id }) => advice.get(id).chance;
      survivors.push(chanceThresholds.map((bar) => twelve.filter((rune, at) =>
        chance(rune) === 1 && chance(birth[at]) >= bar && chance(nine[at]) >= bar).length));
    }
  }
  const fixed = (shares[0] + shares[2] + shares[4]) / 3;
  console.log(`Top ${qualityShare * 100} %: finished keepers per slot ${shares.map((share) => `${(share * 100).toFixed(1)} %`).join(', ')}.`);
  for (const slot of [2, 4, 6]) {
    assert.ok(shares[slot - 1] >= 0.6 * fixed, `Slot ${slot} keeps ${shares[slot - 1]} against ${fixed} on the fixed slots.`);
  }
  if (reportFunnel) for (const [policy, bar] of chanceThresholds.entries()) {
    console.log(`  Power-up chance ${bar * 100} %: ${survivors.map((counts) => counts[policy]).join(', ')} keepers from ${checkpoints[0][0].length} drops per slot (${funnelRuns} sampled futures).`);
  }
}
for (let runeQuality = 1; runeQuality <= 5; runeQuality += 1) {
  const settings = { ...qualitySettings, runeQuality };
  const result = await runeAdvice(population, roles, settings, base);
  assert.equal(result.size, population.length);
  for (const row of result.values()) {
    if (row.requirement !== null) assert.ok(row.requirement <= qualityAllowances[runeQuality - 1]);
    if (!row.unprotectedAdvice && row.verdict === 'keep') {
      assert.ok(row.qualityShare !== null && row.qualityShare <= row.requirement);
    }
  }
}
assert.equal((await runeAdvice([], roles, qualitySettings, base)).size, 0);
assert.ok([...(await runeAdvice(population, [], qualitySettings, base)).values()]
  .every((row) => row.verdict === 'sell' && row.role === null));
/* A slot unable to carry the only requested stat must stay unusable. Balancing
   never invents a useful property or rescues a zero-value rune. */
const defOnly = withRefreshedMetrics({ ...roles[0], id: 'def-only', name: 'DEF only',
  targets: { def: 3000 }, slots: {
    slot2: { preferred: ['Def%'], acceptable: [] }, slot4: { preferred: ['Def%'], acceptable: [] },
    slot6: { preferred: ['Def%'], acceptable: [] },
  } });
const barred = ordinarySample(1, 6, 24, 12, 'drop');
assert.ok([...(await runeAdvice(barred, [defOnly], qualitySettings, base)).values()].every((row) => row.verdict === 'sell'));
/* A beginner's reference is evidence about the common scale, not a separate
   scoring path. Finished Hero and Rare runes must remain usable at the first stop. */
const beginnerBase = new Map([...base,
  ['No type', { hp: 10404, atk: 720, def: 608, spd: 104, criRate: 17, criDmg: 50, res: 17, acc: 4 }],
]);
const beginnerRunes = [5, 6].flatMap((stars) => [1, 2, 3, 4, 5, 6]
  .flatMap((slot) => ordinarySample(slot, stars, 84, 12, 'drop', 900_000)));
const beginner = await runeAdvice(beginnerRunes, roles,
  { ...qualitySettings, runeQuality: 1 }, beginnerBase);
const nextStop = await runeAdvice(beginnerRunes, roles,
  { ...qualitySettings, runeQuality: 2 }, beginnerBase);
for (const stars of [5, 6]) for (const grade of ['Rare', 'Hero']) {
  const group = beginnerRunes.filter((rune) => rune.stars === stars && rune.rarity === grade);
  const kept = group.filter((rune) => beginner.get(rune.id)?.verdict === 'keep').length;
  assert.ok(kept > 0, `${stars}-star ${grade} runes must have viable beginner keepers.`);
  console.log(`Beginner ${stars}-star ${grade}: ${kept} / ${group.length} finished runes kept.`);
}
for (const rune of beginnerRunes) if (nextStop.get(rune.id)?.verdict === 'keep') {
  assert.equal(beginner.get(rune.id)?.verdict, 'keep', 'The second quality stop must not re-admit a beginner Sell.');
}
console.log('PASS: whole-slot quality allowances, finished-rune slot balance, uniform mains, mixed grades, checkpoint identity and empty inputs.');
