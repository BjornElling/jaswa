import { monsterIdentity, type MonsterIdentity } from './monster-identity';

export type MonsterSelectionRecord = {
  masterId: unknown;
  level: number | null;
  maxSkilled: boolean;
  /** How many copies this row represents, including a shrine stack. */
  copies: number;
};

export type MonsterSelectionRequirements = {
  alreadyHaveLevel40: boolean;
  familyFullySkilled: boolean;
  fodderMon: boolean;
  notNeeded: boolean;
  candidateLevel: number | null;
};

export type MonsterSelectionIndex = {
  matches: (masterId: unknown, requirements: MonsterSelectionRequirements) => boolean;
};

export type MonsterCopyRecord = {
  masterId: unknown;
  /* How many copies this record stands for: one for a monster, the export's
     quantity for a shrine stack. */
  copies: number;
};

export type MonsterCopyIndex = {
  copies: (masterId: unknown) => number;
};

/** A levelled alternate release can safeguard a candidate of the same element. */
function fodderTwinKey(monster: MonsterIdentity): string | undefined {
  if (monster.skillFamilyId === undefined || monster.skillFamilyId <= 0 || !/[01][1-5]$/.test(monster.masterId)) return undefined;
  return `${monster.skillFamilyId}:${monster.masterId.at(-1)}`;
}

/**
 * How many copies of one exact form a set of records holds: one master id, so
 * one element at one awakening stage. Separate entries and shrine stacks of that
 * form add up; its other awakening stages do not.
 *
 * This is the one place the account is counted per form rather than per
 * monster, and it is a developer decision (`ACCOUNT-TABLES.md` §4.1, November
 * 20, 2026): "Have ≥ 4" beside a row reading ×1 must not pass because twelve
 * unawakened copies sit in the Sealed Shrine. Every other condition — the
 * selection index below, search — still folds awakenings into one monster.
 *
 * Which records are counted is the caller's question; Storage counts every
 * location, so hiding one does not change what the account holds.
 */
export function createMonsterCopyIndex(records: readonly MonsterCopyRecord[]): MonsterCopyIndex {
  const copiesByForm = new Map<string, number>();
  for (const record of records) {
    const copies = Number.isSafeInteger(record.copies) && record.copies > 0 ? record.copies : 1;
    const form = String(record.masterId);
    copiesByForm.set(form, (copiesByForm.get(form) ?? 0) + copies);
  }
  return { copies: (masterId) => copiesByForm.get(String(masterId)) ?? 0 };
}

/**
 * Index the account once, then answer every Storage filter against the same
 * identity rules. A family must contain at least one Lv. 40 monster: without
 * one, "all Lv. 40" would be true merely because there is nothing to inspect.
 */
export function createMonsterSelectionIndex(records: readonly MonsterSelectionRecord[]): MonsterSelectionIndex {
  const level40Identities = new Set<string>();
  const level40Families = new Map<number, { allMaxSkilled: boolean }>();
  const level40CopiesByIdentity = new Map<string, number>();
  const copiesByIdentity = new Map<string, number>();
  const level40SecondAwakeningCopiesByIdentity = new Map<string, number>();
  const secondAwakeningCopiesByIdentity = new Map<string, number>();
  const unskilledLevel40FamilyTiers = new Map<number, Set<number | undefined>>();
  const level40FodderTwinKeys = new Set<string>();

  for (const record of records) {
    /* Skill-up fodder can be an unawakened form of the same monster, so the
       safety check follows the monster's identity across its awakening chain.
       Unknown ids keep their raw key instead of collapsing into one unknown
       bucket. */
    const canonical = monsterIdentity(record.masterId);
    const identity = canonical.identityId;
    const awakeningTier = canonical.awakeningTier;
    const copies = Number.isSafeInteger(record.copies) && record.copies > 0 ? record.copies : 1;
    copiesByIdentity.set(identity, (copiesByIdentity.get(identity) ?? 0) + copies);
    if (awakeningTier === 3) {
      secondAwakeningCopiesByIdentity.set(
        identity,
        (secondAwakeningCopiesByIdentity.get(identity) ?? 0) + copies,
      );
    }

    if (record.level === null || record.level < 40) continue;
    const twinKey = fodderTwinKey(canonical);
    if (twinKey !== undefined) level40FodderTwinKeys.add(twinKey);
    const knownIdentity = canonical.known ? canonical.identityId : undefined;
    if (knownIdentity) level40Identities.add(knownIdentity);
    level40CopiesByIdentity.set(identity, (level40CopiesByIdentity.get(identity) ?? 0) + copies);
    if (awakeningTier === 3) {
      level40SecondAwakeningCopiesByIdentity.set(
        identity,
        (level40SecondAwakeningCopiesByIdentity.get(identity) ?? 0) + copies,
      );
    }
    const familyId = canonical.skillFamilyId;
    if (familyId === undefined) continue;
    const state = level40Families.get(familyId) ?? { allMaxSkilled: true };
    state.allMaxSkilled &&= record.maxSkilled;
    level40Families.set(familyId, state);
    if (!record.maxSkilled) {
      const tiers = unskilledLevel40FamilyTiers.get(familyId) ?? new Set<number | undefined>();
      tiers.add(canonical.awakeningTier);
      unskilledLevel40FamilyTiers.set(familyId, tiers);
    }
  }

  return {
    matches(masterId, requirements) {
      const canonical = monsterIdentity(masterId);
      const identity = canonical.known ? canonical.identityId : undefined;
      const familyId = canonical.skillFamilyId;
      const candidateIdentity = canonical.identityId;
      const twinKey = fodderTwinKey(canonical);
      const candidateTier = canonical.awakeningTier;
      const fodderTiers = familyId === undefined ? undefined : unskilledLevel40FamilyTiers.get(familyId);
      const candidateCopies = candidateTier === 3
        ? secondAwakeningCopiesByIdentity.get(candidateIdentity) ?? 0
        : copiesByIdentity.get(candidateIdentity) ?? 0;
      const level40Copies = candidateTier === 3
        ? level40SecondAwakeningCopiesByIdentity.get(candidateIdentity) ?? 0
        : level40CopiesByIdentity.get(candidateIdentity) ?? 0;
      /* The row being tested must not count as the "already have a Lv. 40"
         copy. A lower-level row can use one level-40 copy of the same monster
         line as evidence, while a level-40 row needs another level-40 copy;
         the separate-copy condition still applies to both. */
      const alreadyHaveAnotherLevel40 = requirements.candidateLevel !== null && requirements.candidateLevel >= 40
        ? level40Copies > 1
        : level40Copies > 0;
      const alreadyHaveLevel40Twin = twinKey !== undefined && level40FodderTwinKeys.has(twinKey)
        && (requirements.candidateLevel === null || requirements.candidateLevel < 40);
      const safeSpecificMonster = alreadyHaveAnotherLevel40 || alreadyHaveLevel40Twin
        || candidateCopies > 1;
      const hasNonSecondAwakeningTarget = fodderTiers !== undefined
        && [...fodderTiers].some((tier) => tier !== 3);
      const hasSecondAwakeningTarget = fodderTiers?.has(3) === true;
      const suitableForUnskilledTarget = hasNonSecondAwakeningTarget
        || (hasSecondAwakeningTarget && candidateTier === 3);
      const familyAllMaxSkilled = familyId !== undefined && level40Families.get(familyId)?.allMaxSkilled === true;
      return (!requirements.alreadyHaveLevel40 || (identity !== undefined && level40Identities.has(identity)))
        && (!requirements.familyFullySkilled || familyAllMaxSkilled)
        /* A 2A target can only take another 2A family member as skill-up. A
           non-2A target keeps the game's broader family rule and can take any
           awakening stage. The second gate protects the only copy of a
           monster unless the account holds another copy of its lineage or
           has levelled its same-element collaboration twin. */
        && (!requirements.fodderMon || (suitableForUnskilledTarget && safeSpecificMonster))
        /* The mirror of the condition above: the monster is already levelled in
           another copy — read the same tier-aware way, so a 2A is not declared
           spare on the strength of its 1A — and no Lv. 40 of the family has a
           skill left to take. A family without any Lv. 40 stays out, because
           nothing yet says what it will be wanted for. That keeps the two
           disjoint: fodder needs an unskilled target, this needs there to be none. */
        && (!requirements.notNeeded || (alreadyHaveAnotherLevel40 && familyAllMaxSkilled));
    },
  };
}
