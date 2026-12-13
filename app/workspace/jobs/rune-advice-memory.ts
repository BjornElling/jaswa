/**
 * The newest Rune Clean-up answers, kept so a rune overlay can read one rather
 * than ask again.
 *
 * A rune's advice depends on nothing but the rune, the roles, the settings and
 * the import's reference monsters, so an answer the table already holds *is* the
 * overlay's answer — and asking again costs about a second of the worker per rune.
 * Inputs are compared by the same mathematical content as the table and Statistics,
 * so an unchanged import or a protection toggle cannot discard a useful answer.
 */
import { runeCalculationKey } from '../../domain/runes/rune-calculation-inputs';
import { registerAccountJobReset } from './account-job-memory';
import { referenceLines } from '../../domain/reference/rune-reference-stats';
import type { ReferenceStats } from '../../domain/reference/rune-reference-stats';
import { runeAdviceKey } from '../../domain/runes/cleanup/rune-cleanup-refresh';
import type { GameRecord } from '../../domain/account/game-record';
import type { RuneAdvice } from '../../domain/runes/cleanup/rune-cleanup-advice';
import { withRuneSellProtection } from '../../domain/runes/cleanup/rune-cleanup-advice';
import type { RuneRole } from '../../domain/profiles/rune-roles';
import type { Rune } from '../../domain/runes/runes';
import type { RunePotentialSettings } from '../../domain/model';

export type RuneAdviceInputs = {
  data: GameRecord;
  settings: RunePotentialSettings;
  roles: readonly RuneRole[];
  /**
   * The reference averages the answers were judged under, where a table holds
   * older ones than `data` now gives (`RUNE-CLEANUP-INTERFACE.md`); read from
   * `data` when absent. Answers are filed under the averages they were judged by,
   * so a held answer is never served as one judged under the account's newer ones.
   */
  base?: ReadonlyMap<string, ReferenceStats> | null;
};

let remembered: { key: string; entries: Map<string, { rune: Rune; advice: RuneAdvice }> } | null = null;

export function clearRuneAdviceMemory(): void { remembered = null; }
registerAccountJobReset(clearRuneAdviceMemory);

function inputsKey(inputs: RuneAdviceInputs): string {
  if (inputs.base !== undefined) return runeCalculationKey({ ...inputs, base: inputs.base });
  const lines = referenceLines(inputs.data);
  const base = lines ? new Map([...lines].map(([type, line]) => [type, line.stats])) : null;
  return runeCalculationKey({ ...inputs, base });
}

const sameRune = (left: Rune, right: Rune) => left === right || runeAdviceKey(left) === runeAdviceKey(right);

/** Keep these answers. Answers for other inputs are dropped: only the newest can be asked for. */
export function rememberRuneAdvice(
  inputs: RuneAdviceInputs, runes: readonly Rune[], advice: ReadonlyMap<string, RuneAdvice>,
): void {
  const key = inputsKey(inputs);
  if (remembered === null || remembered.key !== key) remembered = { key, entries: new Map() };
  /* Sold runes must not accumulate when a new observation has the same reference
     averages. The memory is bounded by the current account's physical stock. */
  const owned = new Set(Array.isArray(inputs.data.runes) ? inputs.data.runes.map((record) =>
    String((record as Record<string, unknown>).rune_id)) : []);
  for (const id of remembered.entries.keys()) if (!owned.has(id)) remembered.entries.delete(id);
  for (const rune of runes) {
    const found = advice.get(rune.id);
    if (found && owned.has(rune.id)) remembered.entries.set(rune.id, { rune, advice: found });
  }
}

export function rememberedRuneAdvice(inputs: RuneAdviceInputs, rune: Rune): RuneAdvice | undefined {
  return rememberedRuneAdviceFor(inputs, [rune]).get(rune.id);
}

/** The same for a whole box, with the inputs compared once rather than once per rune. */
export function rememberedRuneAdviceFor(inputs: RuneAdviceInputs, runes: readonly Rune[]): Map<string, RuneAdvice> {
  const found = new Map<string, RuneAdvice>();
  if (remembered === null || remembered.key !== inputsKey(inputs)) return found;
  for (const rune of runes) {
    const entry = remembered.entries.get(rune.id);
    if (entry && sameRune(entry.rune, rune)) found.set(rune.id, withRuneSellProtection(rune, entry.advice, inputs.settings));
  }
  return found;
}
