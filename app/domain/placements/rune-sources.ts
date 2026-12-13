import { outranks } from '../profiles/monster-priority';
import type { MonsterPriority } from '../profiles/monster-priority';
import type { Preset } from './presets';
import { runeLockOf } from './rune-locks';
import type { RuneLocks } from './rune-locks';
import type { RuneOptimizationSettings } from '../profiles/rune-optimization-settings';

/**
 * **Whose runes one monster may take — the one rule.** Every question of which
 * engraved rune a monster of a preset may move onto itself is answered here,
 * and nowhere else: Rune Optimization's search and its re-reading of a found
 * build read the answer, and the page's switches only feed it
 * (`docs/RUNE-OPTIMIZATION.md` §3, `docs/DECK-PRESETS.md` §4).
 *
 * - **Its own runes** are its own, unless another deck of its pool holds one too.
 * - **A rune on another monster of its team** may be taken from a monster below
 *   it on the team's priority list or off it; from one above it only with
 *   *Include runes from higher-priority monsters*. A monster off the list —
 *   only Scenario has one — takes no engraved rune without *Include*.
 * - **A rune another preset holds** follows preset order before monster order.
 *   Any holder above this preset needs *Include runes from higher-priority
 *   monsters*. In a shared pool this applies even to a rune the monster already
 *   carries, because engraving it claims it from the other presets. Independent
 *   presets can keep their existing placements.
 * - ***Only runes not engraved in preset*** withholds teammates' and other
 *   presets' runes, and leaves *Include* nothing to decide.
 * - **A rune locked** to a monster of another deck of the pool stays there,
 *   whatever the switches say: a lock is the user's own word. Locks inside this
 *   team reach the search on their own (`runeLocksFor`).
 */
export type RuneSourceSettings = Pick<RuneOptimizationSettings, 'runesOnOtherMonsters' | 'includeHigherPriority'>;

/**
 * Whether *Include runes from higher-priority monsters* has anything to decide:
 * not while only runes engraved on no monster are taken. Scenario is no team but
 * has a priority list of its own, so the switch decides there as everywhere
 * else; disabling it there once enforced that list with no way to lift it. The
 * page disables the switch exactly where this is false.
 */
export function includeHigherPriorityApplies(settings: Pick<RuneSourceSettings, 'runesOnOtherMonsters'>): boolean {
  return settings.runesOnOtherMonsters;
}

/**
 * What `withheldRunes` reads of the priority list for `unitId`, and nothing more:
 * the monsters standing above it, unordered, or `'unlisted'` for one off the list,
 * and `null` while the switches leave the list nothing to decide. A question keyed
 * by this is not made new by reordering monsters that all stand on one side of
 * this one — the game reordering a defense, or the user tidying the list — since
 * no answer could differ.
 */
export function priorityRead(priority: MonsterPriority, unitId: string, settings: RuneSourceSettings): readonly string[] | 'unlisted' | null {
  if (!settings.runesOnOtherMonsters || settings.includeHigherPriority) return null;
  const place = priority.indexOf(unitId);
  return place === -1 ? 'unlisted' : [...priority.slice(0, place)].sort();
}

/**
 * Every engraved rune `unitId` may not take, by rune, with the copy holding it —
 * in this team or another preset — so a dimmed build can say whose
 * rune it would have taken.
 */
export function withheldRunes(
  preset: Pick<Preset, 'runeOwner' | 'poolRunes' | 'alternativeRunes'>, unitId: string, priority: MonsterPriority,
  settings: RuneSourceSettings, locks: RuneLocks,
): Record<string, string> {
  const include = includeHigherPriorityApplies(settings) && settings.includeHigherPriority;
  const withheld: Record<string, string> = {};
  for (const [runeId, owner] of preset.runeOwner) {
    if (owner === unitId) continue;
    if (!settings.runesOnOtherMonsters || (!include && !outranks(priority, unitId, owner))) withheld[runeId] = owner;
  }
  for (const [runeId, holder] of preset.alternativeRunes) {
    if (!settings.runesOnOtherMonsters || (!include && holder.higherPriority)) withheld[runeId] = holder.unitId;
  }
  for (const [runeId, holders] of preset.poolRunes) {
    /* No exception for a rune this monster carries here too: the game let the
       overlap be saved but fields neither team with it, so keeping it is no
       answer either. Taken like any other deck's rune, an engrave settles it. */
    const locked = holders.find((holder) => runeLockOf(locks, holder.presetId, holder.unitId, runeId) === 'locked');
    if (locked) withheld[runeId] = locked.unitId;
    else if (!include) {
      const reserved = settings.runesOnOtherMonsters ? holders.find((holder) => holder.higherPriority) : holders[0];
      if (reserved) withheld[runeId] ??= reserved.unitId;
    }
  }
  return withheld;
}
