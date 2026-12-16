/**
 * What is wrong with a preset and what it still lacks (`docs/DECK-PRESETS.md`
 * §5): the one rule behind every mark a preset carries.
 *
 * - **Errors** — a member with fewer than six runes; a rune, artifact or monster
 *   another team of its pool holds too, which the game fields on one of them
 *   only; a turn order Speed Tuning marks with a red cross. *No speed tuning*
 *   takes the enemy cutting in out of that verdict, never a wrong turn order.
 * - **Warnings** — a team short of its content's size; no leader where a member
 *   has a lead that counts there; a member with fewer than two artifacts, or
 *   without a relic. A monster the game refuses an artifact (below 6★) or a relic
 *   (below Lv. 40) lacks none.
 *
 * The speed verdict is read apart from the rest, because each is put right on a
 * page of its own and the way there carries that page's faults alone. Gear is
 * read as the preset's own list reads it: a sold item fills no slot, and the
 * relic is Scenario's. The verdict is the one Speed Tuning's line shows.
 */
import type { GameRecord } from '../account/game-record';
import { leadArea } from '../combat/team-leads';
import { canEngraveArtifacts, canEngraveRelics } from '../monsters/monster-engrave-eligibility';
import { artifactSlotCount, engravedCounts } from '../monsters/monster-grid';
import { monsterInPreset } from '../placements/presets';
import type { accountItems, Preset } from '../placements/presets';
import { isSpeedTeam } from '../profiles/speed-tuning-preferences';
import type { SpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import { elementName } from '../runes/rune-sets';
import { runeSlotCount } from '../runes/rune-set-pairs';
import { leaderSkill, shortLeaderSkill } from './speed-skills';
import { presetTeam } from './speed-team';
import { leadReaches } from './speed-tick';
import { readSpeedTeam, speedTeamStatus } from './speed-tuning-analysis';

/** Each entry is one sentence naming what is wrong and on whom. */
export type PresetIssues = { errors: readonly string[]; warnings: readonly string[] };

type Account = {
  preset: Preset;
  monsterById: ReadonlyMap<string, GameRecord>;
  items: ReturnType<typeof accountItems>;
};
type SetupSource = Account & { nameOf: (unitId: string) => string };
type SpeedSource = Account & { presets: readonly Preset[]; tuning: SpeedTuningPreferences; totemPercent: number };

const none: PresetIssues = { errors: [], warnings: [] };

/** Everything but the speed: what is put right on Presets and where gear is engraved. */
export function presetSetupIssues({ preset, monsterById, items, nameOf }: SetupSource): PresetIssues {
  if (preset.kind === 'scenario') return none;
  /* A member the import does not hold has no gear to count; the speed verdict
     names it, and *No speed tuning* cannot be stated for such a team. */
  const members = preset.members.flatMap((unitId) => {
    const monster = monsterById.get(unitId);
    return monster ? [{ name: nameOf(unitId), monster: monsterInPreset(monster, preset, items) }] : [];
  });
  const runes: string[] = [];
  const artifacts: string[] = [];
  const relics: string[] = [];
  for (const { name, monster } of members) {
    const engraved = engravedCounts(monster);
    if (engraved.runes < runeSlotCount) runes.push(`${name} ${engraved.runes}/${runeSlotCount}`);
    if (engraved.artifacts < artifactSlotCount && canEngraveArtifacts(monster)) artifacts.push(`${name} ${engraved.artifacts}/${artifactSlotCount}`);
    if (!engraved.relic && canEngraveRelics(monster)) relics.push(name);
  }
  const { runeIds, artifactIds, unitIds } = preset.poolConflicts;
  const shared = ([[unitIds.length, 'monster'], [runeIds.length, 'rune'], [artifactIds.length, 'artifact']] as const)
    .filter(([count]) => count > 0).map(([count, what]) => `${count} ${what}${count === 1 ? '' : 's'}`);
  const size = preset.content?.teamSize ?? 0;
  /* A lead tied to an element counts only where a member has that element. */
  const elements = members.map(({ monster }) => elementName(monster.attribute) ?? null);
  const leads = preset.leaderUnitId !== null ? [] : members.flatMap(({ name, monster }) => {
    const lead = leaderSkill(monster.unit_master_id);
    return lead && elements.some((element) => leadReaches([lead], leadArea(preset), element)[0] === 'counts')
      ? [`${name} ${shortLeaderSkill(lead)}`] : [];
  });
  return {
    errors: [
      ...runes.length > 0 ? [`Missing runes: ${runes.join(', ')}.`] : [],
      ...shared.length > 0 ? [`Shared with another team: ${shared.join(', ')}.`] : [],
    ],
    warnings: [
      ...preset.members.length < size ? [`Team not full: ${preset.members.length}/${size} monsters.`] : [],
      ...leads.length > 0 ? [`No leader. Could lead: ${leads.join(', ')}.`] : [],
      ...artifacts.length > 0 ? [`Missing artifacts: ${artifacts.join(', ')}.`] : [],
      ...relics.length > 0 ? [`Missing relic: ${relics.join(', ')}.`] : [],
    ],
  };
}

/** The speed alone: what is put right in Speed Tuning. */
export function presetSpeedIssues({ preset, presets, tuning, monsterById, items, totemPercent }: SpeedSource): PresetIssues {
  if (!isSpeedTeam(preset)) return none;
  const { team, monsters } = presetTeam(preset, presets, tuning, monsterById, items, totemPercent);
  const { faults } = speedTeamStatus(readSpeedTeam({ team, monsters, totemPercent }));
  return faults.length > 0 ? { errors: [`Speed tuning: ${faults.join(' · ')}.`], warnings: [] } : none;
}

export function presetIssues(source: SetupSource & SpeedSource): PresetIssues {
  const setup = presetSetupIssues(source);
  const speed = presetSpeedIssues(source);
  return { errors: [...setup.errors, ...speed.errors], warnings: [...setup.warnings, ...speed.warnings] };
}
