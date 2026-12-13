import { runeCalculationKey } from '../../domain/runes/rune-calculation-inputs';
import type { SortState } from '../../ui/use-sorted-rows';
import type { CalculationBackend } from '../../domain/shared/calculation-summary';
import type { HeldRuneAdvice } from '../../domain/runes/cleanup/rune-cleanup-refresh';
import type { ReferenceStats } from '../../domain/reference/rune-reference-stats';
import type { RuneRole } from '../../domain/profiles/rune-roles';
import type { RunePotentialSettings } from '../../domain/model';

export type RuneCleanupResult = {
  id: number;
  account: string;
  entries: ReadonlyMap<string, HeldRuneAdvice>;
  roles: RuneRole[];
  settings: RunePotentialSettings;
  base: ReadonlyMap<string, ReferenceStats>;
  durationMs: number;
  backend: CalculationBackend;
};

export type RuneCleanupArrangement = { key: string; ids: string[]; known: Set<string> };

/** Owned by the application, not the page: navigation keeps answers and row order,
 * but removing the import or changing accounts discards them. No calculated data
 * goes into preferences or survives an application reload. */
export type RuneCleanupSnapshot = {
  result: RuneCleanupResult | null;
  sort: SortState;
  arranged: RuneCleanupArrangement | null;
  failure: string | null;
};

export type RuneCleanupSession = {
  account: string | null;
  read: () => RuneCleanupSnapshot | null;
  remember: (snapshot: RuneCleanupSnapshot) => void;
};

export function createRuneCleanupSession(account: string | null): RuneCleanupSession {
  let snapshot: RuneCleanupSnapshot | null = null;
  return { account, read: () => snapshot, remember: (next) => { snapshot = next; } };
}

/**
 * Whether the user changed a standard the held list answers. The reference
 * averages are not asked: they follow the game's Lv. 40 roster, so a monster
 * levelled while farming would otherwise empty the table (`AGENTS.md` §5). The
 * list keeps the averages it was judged under, and Calculate takes up the new ones.
 */
export function runeCleanupStandardsChanged(
  result: RuneCleanupResult, roles: readonly RuneRole[], settings: RunePotentialSettings,
): boolean {
  return runeCalculationKey(result) !== runeCalculationKey({ roles, settings, base: result.base });
}
