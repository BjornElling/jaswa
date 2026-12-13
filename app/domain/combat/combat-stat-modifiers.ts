import { percentStatCap } from './combat-stat-limits';

export const buffStats = ['atk', 'def', 'spd', 'criRate'] as const;
export type BuffStat = typeof buffStats[number];
export const statBuffLabels: Record<BuffStat, string> = {
  atk: 'ATK buff',
  def: 'DEF buff',
  spd: 'SPD buff',
  criRate: 'CRI Rate buff',
};
export const manualBonusStats = ['atk', 'criRate', 'criDmg'] as const;

/** The skills a type artifact can raise the Accuracy of, `[Skill 1]`–`[Skill 3] Accuracy`. */
export const accuracySkills = [1, 2, 3] as const;
export type AccuracySkill = typeof accuracySkills[number];

export type CombatStatModifiers = {
  buffs?: Partial<Record<BuffStat, boolean>>;
  extra?: Partial<Record<typeof manualBonusStats[number], number>>;
  /**
   * The skill whose Accuracy from the type artifact counts into ACC. One at most:
   * the line raises one skill as it is used, so the user names the skill that
   * lands the debuff, and the figure is that skill's ACC. Absent counts none.
   */
  skillAccuracy?: AccuracySkill;
};

export const manualBonusMaximum = percentStatCap;

function isManualBonus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= manualBonusMaximum;
}

export function readManualBonusField(raw: string): number | undefined {
  const value = Number(raw);
  return raw.trim() !== '' && isManualBonus(value) ? value : undefined;
}

function readChoices<K extends string, V>(keys: readonly K[], input: unknown, accepts: (value: unknown) => value is V):
  Partial<Record<K, V>> | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return undefined;
  const stored = input as Record<string, unknown>;
  const choices: Partial<Record<K, V>> = {};
  for (const key of keys) {
    const choice = stored[key];
    if (accepts(choice)) choices[key] = choice;
  }
  return Object.keys(choices).length === 0 ? undefined : choices;
}

const isAccuracySkill = (value: unknown): value is AccuracySkill => (accuracySkills as readonly unknown[]).includes(value);

export function readCombatStatModifiers(input: unknown): CombatStatModifiers | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return undefined;
  const { buffs, extra, skillAccuracy } = input as Record<string, unknown>;
  const readBuffs = readChoices(buffStats, buffs, (value) => typeof value === 'boolean');
  const readExtra = readChoices(manualBonusStats, extra, isManualBonus);
  const readSkill = isAccuracySkill(skillAccuracy) ? skillAccuracy : undefined;
  return readBuffs || readExtra || readSkill
    ? { buffs: readBuffs, extra: readExtra, ...(readSkill === undefined ? {} : { skillAccuracy: readSkill }) } : undefined;
}

/** The modifiers with `skill`'s artifact Accuracy counted, or none where `skill` is absent. */
export function withSkillAccuracy(modifiers: CombatStatModifiers | undefined, skill: AccuracySkill | undefined):
  CombatStatModifiers | undefined {
  return readCombatStatModifiers({ ...modifiers, skillAccuracy: skill });
}

/** UP Effect scales the buff itself. Hundredths keep truncation stable at whole-percent boundaries. */
export function buffPotency(basePercent: number, artifactEffect: number): number {
  return Math.floor(basePercent * (10_000 + Math.round(artifactEffect * 100)) / 10_000);
}
