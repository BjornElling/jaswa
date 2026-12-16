import { describe, expect, it } from 'vitest';
import fixture from '../../../tests/fixtures/rune-optimization-account.json';
import type { GameRecord } from '../account/game-record';
import { accountItems, readPresets } from '../placements/presets';
import { blankSpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import type { SpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import { presetIssueMarks } from '../shared/figure-marks';
import { presetIssues, presetSetupIssues, presetSpeedIssues } from './preset-issues';
import { monstersByUnitId } from './speed-team';

const [first] = fixture.unit_list;
const artifacts = [{ rid: 901 }, { rid: 902 }];

/* One monster, complete unless told otherwise, in a deck whose content has no
   enemy (99) or in Giant's Keep (24), whose enemies outrun it. */
function read({ runes = 6, artifactCount = 2, relic = true, level = 40, stars = 6, leader = 11, deckType = 99, members = [11], tuning = blankSpeedTuningPreferences(), masterId = first.unit_master_id }: {
  runes?: number; artifactCount?: number; relic?: boolean; level?: number; stars?: number; leader?: number; deckType?: number; members?: number[]; masterId?: number; tuning?: SpeedTuningPreferences;
} = {}) {
  const unit = { ...first, unit_master_id: masterId, unit_level: level, class: stars, runes: first.runes.slice(0, runes), artifacts: artifacts.slice(0, artifactCount),
    relics: relic ? [{ rid: 801 }] : [] };
  const data = { ...fixture, unit_list: [unit], runes: [...fixture.runes, ...unit.runes], artifacts,
    deck_list: [{ deck_type: deckType, deck_seq: deckType === 24 ? 101 : 1, unit_id_list: members, leader_unit_id: leader, equip: null }] } as unknown as GameRecord;
  const presets = readPresets(data, []);
  const preset = presets.find((entry) => entry.kind === 'game');
  if (!preset) return null;
  return presetIssues({ preset, presets, tuning, monsterById: monstersByUnitId([unit as unknown as GameRecord]),
    items: accountItems(data), totemPercent: 0, nameOf: () => 'Mon' });
}

const tone = (issues: ReturnType<typeof read>) => issues && presetIssueMarks(issues).map((mark) => mark.tone);

describe('preset issues', () => {
  it('says nothing of a complete preset', () => {
    expect(read()).toEqual({ errors: [], warnings: [] });
    expect(tone(read())).toEqual([]);
  });

  it('makes missing runes an error', () => {
    expect(read({ runes: 5 })).toEqual({ errors: ['Missing runes: Mon 5/6.'], warnings: [] });
    expect(read({ runes: 0 })?.errors).toEqual(['Missing runes: Mon 0/6.']);
  });

  it('makes missing artifacts and a missing relic warnings', () => {
    expect(read({ artifactCount: 1 })).toEqual({ errors: [], warnings: ['Missing artifacts: Mon 1/2.'] });
    expect(read({ relic: false })).toEqual({ errors: [], warnings: ['Missing relic: Mon.'] });
    expect(tone(read({ artifactCount: 0, relic: false }))).toEqual(['yellow']);
  });

  it('asks no relic of a monster the game would refuse one', () => {
    expect(read({ relic: false, level: 39 })).toEqual({ errors: [], warnings: [] });
  });

  it('asks no artifacts of a monster below six stars', () => {
    expect(read({ artifactCount: 0, stars: 5 })).toEqual({ errors: [], warnings: [] });
  });

  it('warns of no leader only where a member has a lead that counts', () => {
    /* An arena lead says nothing in a dungeon, and does in arena. */
    const megan = { deckType: 24, leader: 0, masterId: 15931 };
    expect(read(megan)?.warnings.some((entry) => entry.startsWith('No leader'))).toBe(false);
    expect(read({ ...megan, deckType: 1 })?.warnings).toContain('No leader. Could lead: Mon ATK 21 % · Arena.');
    expect(read({ ...megan, deckType: 1, leader: 11 })?.warnings.some((entry) => entry.startsWith('No leader'))).toBe(false);
  });

  it('warns of a team short of its content, an empty one included', () => {
    expect(read({ deckType: 24 })?.warnings).toEqual(['Team not full: 1/5 monsters.']);
    const presets = readPresets({ ...fixture } as unknown as GameRecord, [
      { id: 'own-a', name: 'A', content: 'giants', members: [], leaderUnitId: null, gear: null },
      { id: 'own-b', name: 'B', content: null, members: [], leaderUnitId: null, gear: null },
    ]);
    const issues = (id: string) => presetSetupIssues({ preset: presets.find((entry) => entry.id === id)!,
      monsterById: new Map(), items: accountItems(undefined), nameOf: String });
    expect(issues('own-a')).toEqual({ errors: [], warnings: ['Team not full: 0/5 monsters.'] });
    expect(issues('own-b')).toEqual({ errors: [], warnings: [] });
  });

  it('keeps a wrong turn order an error under No speed tuning, and drops the enemy', () => {
    const units = fixture.unit_list as unknown as GameRecord[];
    const data = { ...fixture, deck_list: [{ deck_type: 24, deck_seq: 101, unit_id_list: [11, 12], leader_unit_id: 11, equip: null }] } as unknown as GameRecord;
    const presets = readPresets(data, []);
    const preset = presets.find((entry) => entry.kind === 'game')!;
    const masters = units.map((unit) => String(unit.unit_master_id));
    const errors = (order: string[], noSpeedTuning: boolean) => presetSpeedIssues({ preset, presets, totemPercent: 0,
      monsterById: monstersByUnitId(units), items: accountItems(data),
      tuning: { teams: [{ content: 'giants', members: order.map((masterId) => ({ masterId })), orderStated: true, noSpeedTuning }] } }).errors;
    const orders = [masters, [...masters].reverse()];
    /* One of the two orders is the one they move in; the other has both out of place. */
    expect(orders.map((order) => errors(order, true)).sort((left, right) => left.length - right.length))
      .toEqual([[], ['Speed tuning: 2 of 2 out of place.']]);
    for (const order of orders) expect(errors(order, false)[0]).toContain('Enemy can cut in');
  });

  it('makes gear another team of the pool holds an error', () => {
    const runeIds = first.runes.map((rune) => rune.rune_id);
    const data = { ...fixture, runes: [...fixture.runes, ...first.runes], deck_list: [1, 2].map((number) => ({
      deck_type: 2, deck_seq: number, unit_id_list: [number === 1 ? 11 : 12], leader_unit_id: 0,
      equip: [{ unit_id: number === 1 ? 11 : 12, rune_id_list: runeIds.slice(0, 2), artifact_id_list: [] }] })) } as unknown as GameRecord;
    const presets = readPresets(data, []);
    const preset = presets.find((entry) => entry.content?.id === 'world-guild')!;
    expect(presetSetupIssues({ preset, monsterById: monstersByUnitId(fixture.unit_list as unknown as GameRecord[]),
      items: accountItems(data), nameOf: () => 'Mon' }).errors).toEqual(['Missing runes: Mon 2/6.', 'Shared with another team: 2 runes.']);
  });

  it('gives one red mark naming everything where there are errors and warnings', () => {
    const issues = read({ runes: 5, artifactCount: 0 });
    expect(issues && presetIssueMarks(issues)).toEqual([
      expect.objectContaining({ tone: 'red', reading: 'Missing runes: Mon 5/6.\nMissing artifacts: Mon 0/2.' }),
    ]);
  });

  it('makes a failed speed tuning an error until the team is said not to be tuned against enemies', () => {
    expect(read({ deckType: 24 })?.errors).toEqual([expect.stringMatching(/^Speed tuning: Enemy can cut in \(stage /)]);
    const tuning: SpeedTuningPreferences = { teams: [
      { content: 'giants', members: [{ masterId: String(first.unit_master_id) }], orderStated: false, noSpeedTuning: true }] };
    expect(read({ deckType: 24, tuning })?.errors).toEqual([]);
  });
});
