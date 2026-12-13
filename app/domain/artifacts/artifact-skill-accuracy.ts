import type { Artifact } from './artifacts';
import type { ArtifactCategory, ArtifactGrade } from './artifact-properties';
import type { MonsterArchetype } from '../monsters/monster-catalog';
import type { AccuracySkill } from '../combat/combat-stat-modifiers';

/**
 * The Accuracy an engraved artifact adds to one skill — `[Skill 1] Accuracy`
 * through `[Skill 3] Accuracy` — for *Leads and bonuses* to name beside the
 * leads, each line with a box that counts it.
 *
 * **Counted only when chosen, and one skill at most.** The line raises the
 * Accuracy of one skill as it is used, not the monster's ACC, so counting it
 * unasked would credit every skill with what only one gets, and the Accuracy
 * goal would look met by a skill that never applies a debuff. The user names the
 * skill that lands the debuff (`CombatStatModifiers.skillAccuracy`), and
 * `combatBase` adds that skill's line to ACC for every figure, range, shortfall
 * and search (`RUNE-OPTIMIZATION.md` §2.2.3). Only type artifacts carry these
 * lines, so a skill has one line at most.
 */
export type ArtifactSkillAccuracy = {
  artifactId: string;
  category: ArtifactCategory;
  /* What the line's emblem draws: the artifact's grade and class. */
  grade: ArtifactGrade;
  element: string | null;
  archetype: MonsterArchetype | null;
  skill: AccuracySkill;
  /** Hundredths of a percentage point, as the artifact line carries it. */
  valueHundredths: number;
};

const skillOfProperty: Readonly<Record<number, AccuracySkill>> = { 407: 1, 408: 2, 409: 3 };

/** The artifact property that raises `skill`'s Accuracy. */
export const skillAccuracyProperty: Readonly<Record<AccuracySkill, number>> = { 1: 407, 2: 408, 3: 409 };

/** Every skill-Accuracy line on the given artifacts, by skill. */
export function artifactSkillAccuracy(artifacts: readonly Artifact[]): ArtifactSkillAccuracy[] {
  return artifacts.flatMap((artifact) => artifact.subProperties.flatMap((line) => {
    const skill = skillOfProperty[line.definition.id];
    return skill === undefined ? []
      : [{ artifactId: artifact.id, category: artifact.category, grade: artifact.grade, element: artifact.element,
        archetype: artifact.archetype, skill, valueHundredths: line.valueHundredths }];
  })).sort((left, right) => left.skill - right.skill);
}
