import { describe, expect, it } from 'vitest';
import fixture from '../../../tests/fixtures/rune-optimization-account.json';
import type { GameRecord } from '../account/game-record';
import { accountItems, readPresets } from '../placements/presets';
import { blankSpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import type { SpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import { presetIssueMarks } from '../shared/figure-marks';
import { presetIssues } from './preset-issues';
import { monstersByUnitId } from './speed-team';

const [first] = fixture.unit_list;
const artifacts = [{ rid: 901 }, { rid: 902 }];

/* One monster, complete unless told otherwise, in a deck whose content has no
   enemy (99) or in Giant's Keep (24), whose enemies outrun it. */
function read({ runes = 6, artifactCount = 2, relic = true, level = 40, deckType = 99, members = [11], tuning = blankSpeedTuningPreferences() }: {
  runes?: number; artifactCount?: number; relic?: boolean; level?: number; deckType?: number; members?: number[]; tuning?: SpeedTuningPreferences;
} = {}) {
  const unit = { ...first, unit_level: level, runes: first.runes.slice(0, runes), artifacts: artifacts.slice(0, artifactCount),
    relics: relic ? [{ rid: 801 }] : [] };
  const data = { ...fixture, unit_list: [unit], runes: [...fixture.runes, ...unit.runes], artifacts,
    deck_list: [{ deck_type: deckType, deck_seq: deckType === 24 ? 101 : 1, unit_id_list: members, equip: null }] } as unknown as GameRecord;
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

  it('gives one red mark naming everything where there are errors and warnings', () => {
    const issues = read({ runes: 5, artifactCount: 0 });
    expect(issues && presetIssueMarks(issues)).toEqual([
      expect.objectContaining({ tone: 'red', reading: 'Missing runes: Mon 5/6.\nMissing artifacts: Mon 0/2.' }),
    ]);
  });

  it('makes a failed speed tuning an error until the team is said not to be tuned', () => {
    expect(read({ deckType: 24 })?.errors).toEqual([expect.stringMatching(/^Speed tuning: Enemy can cut in \(stage /)]);
    const tuning: SpeedTuningPreferences = { teams: [
      { content: 'giants', members: [{ masterId: String(first.unit_master_id) }], orderStated: false, noSpeedTuning: true }] };
    expect(read({ deckType: 24, tuning })).toEqual({ errors: [], warnings: [] });
  });
});
