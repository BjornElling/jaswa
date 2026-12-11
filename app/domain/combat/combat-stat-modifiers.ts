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

export type CombatStatModifiers = {
  buffs?: Partial<Record<BuffStat, boolean>>;
  extra?: Partial<Record<typeof manualBonusStats[number], number>>;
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

export function readCombatStatModifiers(input: unknown): CombatStatModifiers | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return undefined;
  const { buffs, extra } = input as Record<string, unknown>;
  const readBuffs = readChoices(buffStats, buffs, (value) => typeof value === 'boolean');
  const readExtra = readChoices(manualBonusStats, extra, isManualBonus);
  return readBuffs || readExtra ? { buffs: readBuffs, extra: readExtra } : undefined;
}

/** UP Effect scales the buff itself. Hundredths keep truncation stable at whole-percent boundaries. */
export function buffPotency(basePercent: number, artifactEffect: number): number {
  return Math.floor(basePercent * (10_000 + Math.round(artifactEffect * 100)) / 10_000);
}
