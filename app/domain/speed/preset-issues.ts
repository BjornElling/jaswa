/**
 * What a preset still lacks, in two ranks (`docs/DECK-PRESETS.md` §5): the
 * one rule behind the mark beside a preset's faces in the preset menu.
 *
 * - **Errors** — a member with fewer than six runes, or a turn order Speed
 *   Tuning marks with a red cross. *No speed tuning* is the user's word that the
 *   team's speed is no question, so it clears the second.
 * - **Warnings** — a member with fewer than two artifacts, or one at Lv. 40
 *   without a relic. Below Lv. 40 the game refuses a relic, so none is missing.
 *
 * Gear is read as the preset's own list reads it: a sold item fills no slot, and
 * the relic is Scenario's. The speed verdict is the one Speed Tuning's line
 * shows, never a reading of its own.
 */
import type { GameRecord } from '../account/game-record';
import { canEngraveRelics } from '../monsters/monster-engrave-eligibility';
import { artifactSlotCount, engravedCounts } from '../monsters/monster-grid';
import type { accountItems, Preset } from '../placements/presets';
import { isSpeedTeam } from '../profiles/speed-tuning-preferences';
import type { SpeedTuningPreferences } from '../profiles/speed-tuning-preferences';
import { runeSlotCount } from '../runes/rune-set-pairs';
import { presetTeam } from './speed-team';
import { readSpeedTeam, speedTeamStatus } from './speed-tuning-analysis';

/** Each entry is one sentence naming what is missing and on whom. */
export type PresetIssues = { errors: readonly string[]; warnings: readonly string[] };

export function presetIssues({ preset, presets, tuning, monsterById, items, totemPercent, nameOf }: {
  preset: Preset;
  presets: readonly Preset[];
  tuning: SpeedTuningPreferences;
  monsterById: ReadonlyMap<string, GameRecord>;
  items: ReturnType<typeof accountItems>;
  totemPercent: number;
  nameOf: (unitId: string) => string;
}): PresetIssues {
  if (!isSpeedTeam(preset)) return { errors: [], warnings: [] };
  const { team, monsters } = presetTeam(preset, presets, tuning, monsterById, items, totemPercent);
  const runes: string[] = [];
  const artifacts: string[] = [];
  const relics: string[] = [];
  /* A member the import does not hold has no gear to count; the speed verdict
     names it, and *No speed tuning* cannot be stated for such a team. */
  for (const unitId of preset.members) {
    const monster = monsters.get(unitId);
    if (!monster) continue;
    const engraved = engravedCounts(monster);
    if (engraved.runes < runeSlotCount) runes.push(`${nameOf(unitId)} ${engraved.runes}/${runeSlotCount}`);
    if (engraved.artifacts < artifactSlotCount) artifacts.push(`${nameOf(unitId)} ${engraved.artifacts}/${artifactSlotCount}`);
    if (!engraved.relic && canEngraveRelics(monster)) relics.push(nameOf(unitId));
  }
  const speed = team.noSpeedTuning ? null : speedTeamStatus(readSpeedTeam({ team, monsters, totemPercent }));
  return {
    errors: [
      ...runes.length > 0 ? [`Missing runes: ${runes.join(', ')}.`] : [],
      ...speed?.state === 'bad' ? [`Speed tuning: ${speed.text}.`] : [],
    ],
    warnings: [
      ...artifacts.length > 0 ? [`Missing artifacts: ${artifacts.join(', ')}.`] : [],
      ...relics.length > 0 ? [`Missing relic: ${relics.join(', ')}.`] : [],
    ],
  };
}
