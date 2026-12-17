import { monsterIdentity, type MonsterIdentity } from './monster-identity';

export type MonsterSelectionRecord = {
  /** The record's own key, unique within the records indexed together. */
  key: string;
  masterId: unknown;
  level: number | null;
  maxSkilled: boolean;
  /** Skill-ups the record has taken; `null` when the export does not say. */
  skillUps: number | null;
  /** How many copies this row represents, including a shrine stack. */
  copies: number;
  /**
   * The caller's preference for keeping this record when everything that
   * measures a copy's worth ties: lower is kept first.
   */
  keepRank: number;
};

export type MonsterSelectionRequirements = {
  alreadyHaveLevel40: boolean;
  familyFullySkilled: boolean;
  fodderMon: boolean;
  notNeeded: boolean;
  /** The key of the record being tested; one the index does not hold is never kept back. */
  candidateKey: string;
  candidateLevel: number | null;
};

export type MonsterSelectionIndex = {
  matches: (masterId: unknown, requirements: MonsterSelectionRequirements) => boolean;
  /**
   * Whether this record holds the one copy *Fodder mon* keeps back, because
   * nothing levelled yet stands for its monster. A record holding several
   * copies still offers the others as fodder.
   */
  keptBack: (key: string) => boolean;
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

/** A copy that still wants skill-ups, which fodder of its family can feed. */
type SkillUpTarget = { key: string; awakeningTier: number | undefined; copies: number };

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
  const level40SecondAwakeningCopiesByIdentity = new Map<string, number>();
  const skillUpTargetsByFamily = new Map<number, SkillUpTarget[]>();
  const level40FodderTwinKeys = new Set<string>();

  for (const record of records) {
    /* A copy wants skill-ups once the user has started raising it: any level
       above 1 marks it as kept rather than fresh (developer decision, December
       17, 2026). Lv. 40 is no longer required; it only meant that a Lv. 38
       monster missing every skill-up was treated as though nothing wanted
       fodder. A level the export never states is not evidence of a choice. */
    const targetFamily = monsterIdentity(record.masterId).skillFamilyId;
    if (targetFamily !== undefined && !record.maxSkilled && record.level !== null && record.level > 1) {
      const targets = skillUpTargetsByFamily.get(targetFamily) ?? [];
      targets.push({
        key: record.key,
        awakeningTier: monsterIdentity(record.masterId).awakeningTier,
        copies: Number.isSafeInteger(record.copies) && record.copies > 0 ? record.copies : 1,
      });
      skillUpTargetsByFamily.set(targetFamily, targets);
    }
  }

  for (const record of records) {
    /* Skill-up fodder can be an unawakened form of the same monster, so the
       safety check follows the monster's identity across its awakening chain.
       Unknown ids keep their raw key instead of collapsing into one unknown
       bucket. */
    const canonical = monsterIdentity(record.masterId);
    const identity = canonical.identityId;
    const awakeningTier = canonical.awakeningTier;
    const copies = Number.isSafeInteger(record.copies) && record.copies > 0 ? record.copies : 1;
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
  }

  /* With nothing levelled to stand for a monster, Fodder mon keeps one copy of
     it back however many there are — offering every copy would spend the
     monster the account has not yet decided about. The copy kept is the one
     worth most: the highest level, then the furthest awakening, then the most
     skill-ups, and only then the caller's place preference. Location only
     breaks a tie, so a copy the user has already invested in is never offered
     while a fresh one is kept. A 2A candidate takes only 2A material, so its
     copies are a scope of their own, as in `matches` below. */
  const keepFirst = (left: MonsterSelectionRecord, right: MonsterSelectionRecord): number =>
    (right.level ?? 0) - (left.level ?? 0)
    || (monsterIdentity(right.masterId).awakeningTier ?? 0) - (monsterIdentity(left.masterId).awakeningTier ?? 0)
    || (right.skillUps ?? 0) - (left.skillUps ?? 0)
    || left.keepRank - right.keepRank
    || left.key.localeCompare(right.key);
  const keeperByScope = new Map<string, MonsterSelectionRecord>();
  const copiesByKey = new Map<string, number>();
  for (const record of records) {
    const canonical = monsterIdentity(record.masterId);
    copiesByKey.set(record.key, Number.isSafeInteger(record.copies) && record.copies > 0 ? record.copies : 1);
    const twinKey = fodderTwinKey(canonical);
    if (twinKey !== undefined && level40FodderTwinKeys.has(twinKey)) continue;
    const scopes = [
      ...(level40CopiesByIdentity.has(canonical.identityId) ? [] : [`all:${canonical.identityId}`]),
      ...(canonical.awakeningTier === 3 && !level40SecondAwakeningCopiesByIdentity.has(canonical.identityId)
        ? [`2a:${canonical.identityId}`] : []),
    ];
    for (const scope of scopes) {
      const keeper = keeperByScope.get(scope);
      if (!keeper || keepFirst(record, keeper) < 0) keeperByScope.set(scope, record);
    }
  }
  const keptBackKeys = new Set([...keeperByScope.values()].map((record) => record.key));

  return {
    keptBack: (key) => keptBackKeys.has(key),
    matches(masterId, requirements) {
      const canonical = monsterIdentity(masterId);
      const identity = canonical.known ? canonical.identityId : undefined;
      const familyId = canonical.skillFamilyId;
      const candidateIdentity = canonical.identityId;
      const candidateTier = canonical.awakeningTier;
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
      /* A Lv. 40 candidate is spare only beside another Lv. 40 copy. Below
         that, every copy is spare except the one kept back above, and a record
         holding several copies still has the rest to offer. */
      const safeSpecificMonster = requirements.candidateLevel !== null && requirements.candidateLevel >= 40
        ? alreadyHaveAnotherLevel40
        : !keptBackKeys.has(requirements.candidateKey) || (copiesByKey.get(requirements.candidateKey) ?? 1) > 1;
      /* A 2A target can only take another 2A family member as skill-up; a
         non-2A target keeps the game's broader family rule and takes any
         awakening stage. The target must be another copy: a levelled copy
         below Lv. 40 is both a target and a candidate, and cannot feed itself. */
      const hasSkillUpTarget = familyId !== undefined
        && (skillUpTargetsByFamily.get(familyId) ?? []).some((target) =>
          (target.key !== requirements.candidateKey || target.copies > 1)
          && (target.awakeningTier !== 3 || candidateTier === 3));
      const familyAllMaxSkilled = familyId !== undefined && level40Families.get(familyId)?.allMaxSkilled === true;
      return (!requirements.alreadyHaveLevel40 || (identity !== undefined && level40Identities.has(identity)))
        && (!requirements.familyFullySkilled || familyAllMaxSkilled)
        /* The second gate keeps one copy of a monster back unless the account
           has levelled its lineage or its same-element collaboration twin. */
        && (!requirements.fodderMon || (hasSkillUpTarget && safeSpecificMonster))
        /* The mirror of the condition above: the monster is already levelled in
           another copy — read the same tier-aware way, so a 2A is not declared
           spare on the strength of its 1A — every Lv. 40 of the family is max
           skilled, and no other copy it could feed wants a skill-up. A family
           without any Lv. 40 stays out, because nothing yet says what it will
           be wanted for. That keeps the two disjoint: fodder needs a target,
           this needs there to be none. */
        && (!requirements.notNeeded || (alreadyHaveAnotherLevel40 && familyAllMaxSkilled && !hasSkillUpTarget));
    },
  };
}
