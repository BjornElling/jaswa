import { Input } from '../../ui/forms/fields';
import { compareRankedFigures } from '../../domain/runes/optimization/rune-optimization-ranking';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, InlineButton, LabelSwap } from '../../ui/button';
import { CalculationActions, CalculationNote } from '../../ui/calculation-actions';
import { calculationOutdated } from '../../ui/calculation-outdated';
import { CalculationStatus } from '../../ui/calculation-status';
import { FigureMarks } from '../../ui/figure-marks';
import { buildIssueMarks, fightAddition } from '../../domain/shared/figure-marks';
import { FightAdditionText } from '../monsters/public';
import { CheckboxRow, RadioLine } from '../../ui/form-controls';
import { buffStats, manualBonusStats, withSkillAccuracy } from '../../domain/combat/combat-stat-modifiers';
import { Dropdown, SelectRule } from '../../ui/dropdown';
import { MonsterPortrait } from '../../ui/gear/monster-portrait';
import { GameStatisticsButton } from '../monsters/public';
import type { OpenMonsterStatistics } from '../monsters/public';
import { PencilIcon } from '../../ui/pencil-icon';
import type { OpenMonsterOverlay } from '../../ui/gear/monster-link';
import type { OpenSpeedTeamOverlay } from '../presets/public';
import { isSpeedTeam } from '../../domain/profiles/speed-tuning-preferences';
import { PageHeader } from '../../ui/page-chrome';
import { RuneBuildField } from '../../ui/forms/rune-build-field';
import { RuneBuildOverlay } from './rune-build-overlay';
import { buildIssueReading } from '../../domain/runes/optimization/rune-build-issues';
import type { OpenRuneOverlay } from '../../ui/gear/rune-link';
import { RuneSlotMainField } from '../../ui/forms/rune-slot-main-field';
import { StatRangeField } from '../../ui/forms/stat-range-field';
import { TableColumnGroup } from '../../ui/data-table-page';
import { SortMark } from '../../ui/sortable-table';
import { WorkspacePage } from '../../ui/workspace-page';
import { useRuneOptimizationWork } from './use-rune-optimization-work';
import { runeOptimizationFinishedWarning, runeOptimizationWorkWarning } from '../../domain/runes/optimization/rune-optimization-work';
import { cancelRuneOptimization, optimizeRuneBuilds, stopRuneOptimization } from '../../workspace/jobs/rune-optimization-client';
import type { RuneOptimizationAnswer, RuneOptimizationPhase } from '../../domain/runes/optimization/rune-optimization-protocol';
import { formatNumber } from '../../domain/shared/formatting';
import type { GeneralSettings } from '../../domain/model';
import { readArtifact } from '../../domain/artifacts/artifacts';
import type { Artifact } from '../../domain/artifacts/artifacts';
import { artifactSkillAccuracy } from '../../domain/artifacts/artifact-skill-accuracy';
import { canEngraveArtifacts } from '../../domain/monsters/monster-engrave-eligibility';
import type { GameRecord } from '../../domain/account/game-record';
import { runeSlotKeys } from '../../domain/profiles/monster-defaults';
import type { RuneSlotKey } from '../../domain/profiles/monster-defaults';
import { monsterPresentation } from '../../domain/monsters/monster-catalog';
import { monsterNameCollator } from '../../domain/monsters/monster-grid';
import { presetPriorityOf } from '../../domain/profiles/monster-priority';
import { includeHigherPriorityApplies, priorityRead, withheldRunes } from '../../domain/placements/rune-sources';
import { monsterCopyNames } from '../../domain/monsters/monster-names';
import { monsterStatTargetKeys, profilesIn, readTargetField } from '../../domain/profiles/monster-preferences';
import { completedTeamSets, isStatFigure, ledStats, monsterStatSheet } from '../../domain/combat/monster-stats';
import type { CombatBonuses, Leads, MonsterStatSheet, TeammateSets } from '../../domain/combat/monster-stats';
import { AreaLines, ArtifactAccuracyCaption, CombatBuffFields, CustomBonusFields, LeadFields, TeamLeads } from '../monsters/public';
import type { ArtifactAccuracyChoice } from '../monsters/public';
import { areaFacts } from '../../domain/reference/area-facts';
import { accountItems, scenarioPresetId, monsterInPreset, runesInPreset } from '../../domain/placements/presets';
import { noTeamBonuses, rosterOf, teamBonusesFor } from '../../domain/combat/team-leads';
import { elementAdvantageHeld } from '../../domain/combat/element-advantage';
import type { Preset } from '../../domain/placements/presets';
import { runeLockOf, runeLockScope, runeLocksFor } from '../../domain/placements/rune-locks';
import type { RuneLock, RuneLocks } from '../../domain/placements/rune-locks';
import { craftRollAssumptions, craftRollLabels, craftRoundingLabels } from '../../domain/runes/craft/rune-craft-items';
import { creditKey } from '../../domain/runes/craft/rune-craft-end-state';
import type { CraftAssumption } from '../../domain/runes/craft/rune-craft-end-state';
import type { CraftItem, CraftRollAssumption } from '../../domain/runes/craft/rune-craft-items';
import { estimateRuneOptimizationBuilds, figureIndex } from '../../domain/runes/optimization/rune-optimization-problem';
import type { RankFigure, RuneOptimizationInput, RuneOptimizationRequirements } from '../../domain/runes/optimization/rune-optimization-problem';
import { buildFollowable, currentBuilds } from '../../domain/runes/optimization/rune-optimization-refresh';
import { engravingQuestionKey } from '../../workspace/engraving-question';
import type { CurrentBuild } from '../../domain/runes/optimization/rune-optimization-refresh';
import { askable, profileRequirements } from '../../domain/runes/optimization/rune-optimization-requirements';
import type { RequirementsDraft } from '../../domain/runes/optimization/rune-optimization-requirements';
import {
  craftUseLabels, craftUses, runeOptimizationDepthPlans, runeOptimizationDepthReach, runeOptimizationDepths,
  runeOptimizationMonsterKey, runeOptimizationResultCounts,
} from '../../domain/profiles/rune-optimization-settings';
import type { CraftUse, RuneOptimizationSettings } from '../../domain/profiles/rune-optimization-settings';
import { roleTargetColumns } from '../../domain/profiles/rune-roles';
import { referenceLines } from '../../domain/reference/rune-reference-stats';
import { runeSlotMainByEffect, runeSlotMainsBySlot } from '../../domain/runes/rune-slot-mains';
import { activeRuneSets } from '../../domain/runes/rune-sets';
import { runeBuildName } from '../../domain/runes/rune-set-pairs';
import { readRune } from '../../domain/runes/runes';
import type { Rune } from '../../domain/runes/runes';
import { useSessionStorageState } from '../../ui/session-state';
import { runeOptimizationTableColumns, columnClasses, sortMarkSide } from '../../ui/table-layouts';
import type { ImportedGame, Preferences } from '../../domain/model';

/**
 * **Rune Optimization — the page.** `docs/RUNE-OPTIMIZATION.md` is its contract.
 *
 * The page is a question and its answers. The question is the monster's profile —
 * builds, slot mains, targets, the figure to rank by — laid out for this one
 * calculation, where any part may be changed without touching the profile; how to
 * search is a separate panel of settings that hold for every monster. The answer is
 * a table of whole builds, ranked by the chosen figure — choosing another searches again —
 * with the monster's current build pinned above it as the thing to beat.
 *
 * Nothing here calculates. The requirements come from `rune-optimization-requirements.ts`,
 * the search runs in workers behind `rune-optimization-client.ts`, and every figure
 * in the table is one the Monsters page would print for the same six runes.
 */

const slotNumbers: Record<RuneSlotKey, number> = { slot2: 2, slot4: 4, slot6: 6 };
const noRunes: readonly Rune[] = [];
const noCraftItems: readonly CraftItem[] = [];

/** The eleven figures under the words the profile uses for them. */
const figureLabels: Readonly<Record<RankFigure, string>> = Object.fromEntries(
  roleTargetColumns.map((column) => [column.key, `${column.label}${column.unit ?? ''}`]),
) as Record<RankFigure, string>;

const isString = (value: unknown): value is string => typeof value === 'string';
const searchPhaseWords: Record<RuneOptimizationPhase, string> = {
  candidates: 'Reading rune end states…', reducing: 'Checking rune candidates…',
  guiding: 'Finding promising builds…', searching: 'Searching…', retrying: 'Retrying with one worker…',
};

function withoutAutomaticLeads(values: Leads, automatic: Leads): Leads {
  const stated = { ...values };
  for (const stat of ledStats) {
    if (stated[stat] !== undefined && automatic[stat] !== undefined) stated[stat] = (stated[stat] ?? 0) - (automatic[stat] ?? 0);
  }
  return stated;
}

function withAutomaticLeads(stated: Leads, automatic: Leads): Leads {
  const combined = { ...stated };
  for (const stat of ledStats) {
    if (automatic[stat] !== undefined) combined[stat] = (combined[stat] ?? 0) + (automatic[stat] ?? 0);
  }
  return combined;
}

type MonsterOption = { unitId: string; masterId: string; name: string; record: GameRecord };

/* The question the table answers — the monster and the requirements as they stood
   when it was searched, `inputKey` for the settings — and the account as the search read it:
   `runes` and `items`, which a build is re-read against when a sync brings
   back the work the player did from the table. */
type Calculation = {
  inputKey: string;
  presetId: string;
  unitId: string;
  requirements: RuneOptimizationRequirements;
  answer: RuneOptimizationAnswer;
  runes: ReadonlyMap<string, Rune>;
  items: ReadonlyMap<string, CraftItem>;
  resultCount: number;
  id: number;
};

type ResultRow = { index: number; build: CurrentBuild; name: string; mains: string; issue: string };


function buildNameOf(setIds: readonly number[]): string {
  return runeBuildName(activeRuneSets({ runes: setIds.map((setId) => ({ set_id: setId })) }).map((set) => set.name));
}

/* A build's set name says nothing of slots 2, 4 and 6, and two builds of the same
   sets differ there more than anywhere. The mains are named in the vocabulary of
   the slot main fields above the table, so the two read alike; a slot no rune
   fills reads `—`. */
function slotMainsOf(runes: readonly { slot: number; mainStatId: number | undefined }[]): string {
  return [2, 4, 6].map((slot) => {
    const id = runes.find((rune) => rune.slot === slot)?.mainStatId;
    return (id === undefined ? undefined : runeSlotMainByEffect(id)) ?? '—';
  }).join('/');
}

const countWords: ReadonlyArray<readonly [number, string]> = [
  [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'],
];

/* Two significant figures and a word: the estimate is an order of magnitude, and
   "2,147,483,648" would claim a precision it does not have. */
function roughCount(value: number, general: GeneralSettings): string {
  const [scale, word] = countWords.find(([at]) => value >= at) ?? [1, ''];
  const figure = formatNumber(Number((value / scale).toPrecision(2)), general);
  return word ? `${figure} ${word}` : figure;
}

/** A caption that is always one line and always present, so its wording can change without moving a field (`AGENTS.md` §2). */
function Provenance({ children = '' }: { children?: ReactNode }) {
  return <p className="rune-optimization-provenance">{children}</p>;
}

export function RuneOptimizationSection({ game, monsters, preferences, presets, presetId, onSelectPreset, onUpdate, canEngrave, onEngrave,
  runeLocks, onLock, onOpenMonster, onOpenStatistics, onOpenRune, onTuneSpeed, onEditPreset }: {
  game: ImportedGame | null;
  monsters: readonly GameRecord[];
  preferences: Preferences;
  presets: readonly Preset[];
  /** The preset every build on the page is for; `''` reads as Scenario. */
  presetId: string;
  onSelectPreset: (presetId: string) => void;
  onUpdate: (update: Partial<RuneOptimizationSettings>) => void;
  /** Whether builds may be engraved in the game's presets and Scenario; a preset built in JASWA always may. */
  canEngrave: boolean;
  onEngrave: (presetId: string, unitId: string, candidate: import('../../domain/runes/optimization/rune-optimization-refresh').BuildEngraving) => Promise<void>;
  /** Every lock that holds (`rune-locks.ts`). */
  runeLocks: RuneLocks;
  onLock: (presetId: string, unitId: string, runeId: string, lock: RuneLock | null) => Promise<void>;
  onOpenMonster: OpenMonsterOverlay;
  onOpenStatistics: OpenMonsterStatistics;
  onOpenRune: OpenRuneOverlay;
  /** Opens this preset's team over the page. */
  onTuneSpeed: OpenSpeedTeamOverlay;
  /** Leaves for Presets with this preset chosen: a control naming a page (`AGENTS.md` §2.1). */
  onEditPreset: (presetId: string) => void;
}) {
  const settings = preferences.runeOptimization;
  const general = preferences.general;
  const [unitId, setUnitId] = useSessionStorageState<string>(runeOptimizationMonsterKey, '', isString);
  const [edits, setEdits] = useState<{ presetId: string; unitId: string; requirements: RequirementsDraft } | null>(null);
  const [calculation, setCalculation] = useState<Calculation | undefined>();
  const [state, setState] = useState<'idle' | 'calculating' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<RuneOptimizationPhase>('candidates');
  const [error, setError] = useState('');
  /* The build last opened stays marked in the table after its overlay closes, so
     the reader comes back to the row they were reading rather than to the top. */
  const [chosenBuild, setChosenBuild] = useState<number | null>(null);
  const [showingBuild, setShowingBuild] = useState(false);
  const buildOpener = useRef<HTMLElement | null>(null);
  const searchId = useRef(0);

  /* A search the user walked away from gives the processor back. */
  useEffect(() => () => cancelRuneOptimization(), []);

  /* Every build is for one preset: its runes are the preset's, and a rune
     the preset leaves in inventory is in inventory whatever other presets hold (`DECK-PRESETS.md` §4). */
  /* Choose the context before the copy: every preset is reachable, and only
     its members can become the question this page answers. */
  const preset = presets.find((entry) => entry.id === presetId) ?? presets.find((entry) => entry.id === scenarioPresetId);
  const activePresetId = preset?.id ?? scenarioPresetId;
  const tunable = preset !== undefined && isSpeedTeam(preset);
  const items = useMemo(() => accountItems(game?.data), [game]);
  /* Requirements and names follow the shared area profile; gear follows the team. */
  const profileScope = useMemo(() => presets.find((entry) => entry.id === activePresetId)?.profileScope ?? scenarioPresetId,
    [presets, activePresetId]);
  const profiles = useMemo(() => profilesIn(preferences.monsterPreferences, profileScope), [preferences.monsterPreferences, profileScope]);
  const names = useMemo(() => monsterCopyNames(monsters, profiles), [monsters, profiles]);
  const priority = useMemo(() => preset
    ? presetPriorityOf(preset, preferences.monsterPriority, preferences.presetPriority) : [],
  [preset, preferences.monsterPriority, preferences.presetPriority]);
  const priorityIndex = useMemo(() => new Map(priority.map((id, index) => [id, index])), [priority]);
  const options = useMemo<MonsterOption[]>(() => (preset ? monsters : [])
    .filter((monster) => monster.unit_id !== undefined && monster.unit_id !== null
      && preset?.members.includes(String(monster.unit_id)))
    .map((monster) => {
      const id = String(monster.unit_id);
      return { unitId: id, masterId: String(monster.unit_master_id ?? ''), name: names[id]?.name ?? id,
        record: preset ? monsterInPreset(monster, preset, items) : monster };
    })
    .sort((left, right) => {
      const leftRank = priorityIndex.get(left.unitId);
      const rightRank = priorityIndex.get(right.unitId);
      const priorityDifference = leftRank === undefined ? rightRank === undefined ? 0 : 1
        : rightRank === undefined ? -1 : leftRank - rightRank;
      return priorityDifference || monsterNameCollator.compare(left.name, right.name) || left.unitId.localeCompare(right.unitId);
    }),
  [monsters, names, preset, items, priorityIndex]);
  /* Where the monsters off the priority list start; only a split with
     monsters on both sides earns a separator. */
  const unlistedFrom = options.findIndex((option) => !priorityIndex.has(option.unitId));
  const selected = options.find((option) => option.unitId === unitId);
  const buildMonster = useMemo(() => {
    if (!selected) return { unitId, masterId: '', name: '', initial: '?' };
    const display = monsterPresentation(selected.masterId);
    return { unitId: selected.unitId, masterId: selected.masterId, name: selected.name, imageFilename: display.imageFilename, initial: display.shortName };
  }, [selected, unitId]);
  /* A rune's Scenario location may name a copy outside the chosen preset. */
  const monstersByUnitId = useMemo(() => new Map(monsters
    .filter((monster) => monster.unit_id !== undefined && monster.unit_id !== null)
    .map((monster) => {
      const id = String(monster.unit_id);
      return [id, { name: names[id]?.name ?? id, masterId: String(monster.unit_master_id ?? '') }] as const;
    })), [monsters, names]);
  const describeBuild = useCallback((build: CurrentBuild) => buildIssueReading(build, (id) => monstersByUnitId.get(id)?.name), [monstersByUnitId]);

  const roster = useMemo(() => rosterOf(game?.data), [game]);
  /* The team's sets and, outside Scenario, the leads it fights under: both the
     preset's, never the profile's, so an edit here cannot carry a stale one. */
  const team = useMemo(() => preset && selected ? teamBonusesFor(preset, presets, selected.unitId, items, roster) : noTeamBonuses,
    [preset, presets, selected, items, roster]);
  const { teammateSets } = team;
  /* Element advantage the species or the area settles, so no switch here turns it off. */
  const heldAdvantage = elementAdvantageHeld(team, selected?.masterId);
  /* The preset's artifacts on the chosen monster, for *Leads and bonuses* to name
     their skill Accuracy. The one skill ticked counts into ACC through the
     requirements' modifiers, as every other fight bonus does
     (`artifact-skill-accuracy.ts`). */
  const artifactAccuracyLines = useMemo(() => {
    const monster = selected ? roster.get(selected.unitId) : undefined;
    if (!preset || !selected || !monster || !canEngraveArtifacts(monster)) return [];
    return artifactSkillAccuracy((preset.artifactsOf.get(selected.unitId) ?? [])
      .map((id) => readArtifact(items.artifacts.get(id)))
      .filter((artifact): artifact is Artifact => artifact !== null));
  }, [preset, selected, items, roster]);
  const leaderNames = useMemo(() => Object.fromEntries(Object.entries(names).map(([id, entry]) => [id, entry.name])), [names]);
  const profile = useMemo(() => (selected
    ? profileRequirements(selected.unitId, selected.masterId, profiles[selected.unitId], team)
    : undefined), [selected, profiles, team]);
  /* A change made here is for this copy in this preset: the same copy in another
     preset is another question, and does not inherit it. */
  const edited = edits !== null && edits.unitId === unitId && edits.presetId === activePresetId;
  /* The account's buildings enter the composites here as they do on the Monsters
     page and in the overlay, so a build's DMG is the figure those pages show. */
  const buildings = game?.snapshot.buildings;
  const requirements = useMemo(() => {
    const draft = edited ? edits.requirements : profile?.requirements;
    return draft ? {
      ...draft,
      teammateSets,
      leads: team.leads.scenario ? draft.leads : team.leads.bonuses,
      alwaysElementAdvantage: heldAdvantage !== undefined || draft.alwaysElementAdvantage,
      leadRules: team.leads.rules,
      automaticLeadLines: team.leads.automaticLines,
      buildings,
    } : undefined;
  }, [edited, edits, profile, teammateSets, team, heldAdvantage, buildings]);
  /* The requirements as a question the search can take: only once a figure to
     rank by is named, by the profile or here. Nothing names one for the user. */
  const question = useMemo(() => (requirements ? askable(requirements) : undefined), [requirements]);
  const unranked = requirements !== undefined && question === undefined;

  const accountRunes = game?.snapshot.runes ?? noRunes;
  const runes = useMemo(() => (preset ? runesInPreset(accountRunes, preset) : []), [accountRunes, preset]);
  /* A member's runes in the preset are the preset's to say, so a rune its Scenario
     owner does not carry here is unengraved in the game's preset list, however it
     came off — in JASWA or in the game. Only a monster outside the preset is named.
     Where the pool's rune list names its own holders — Siege Battle Defense — every
     defense decides its members' runes, so a monster standing in any of them is
     not named by its Scenario runes either: the game shows those as free. */
  const scenarioPlaces = useMemo(() => {
    const scenario = presets.find((entry) => entry.kind === 'scenario');
    if (!preset || preset.kind === 'scenario' || !scenario) return undefined;
    const pooled = preset.pool !== null && preset.content?.sharedPool?.runeListNames === 'holder'
      ? presets.filter((entry) => entry.pool === preset.pool) : [preset];
    const members = new Set(pooled.flatMap((entry) => entry.members));
    return new Map(accountRunes.map((rune) => {
      const owner = scenario.runeOwner.get(rune.id) ?? null;
      return [rune.id, owner !== null && members.has(owner) ? null : owner];
    }));
  }, [accountRunes, preset, presets]);
  /* The preset's locks as this monster reads them: its team's locks and exclusions.
     What the pool's other decks hold is `withheld`'s to say. */
  const locks = useMemo(() => (preset && unitId !== '' ? runeLocksFor(runeLocks, runeLockScope(preset), unitId) : {}),
    [preset, unitId, runeLocks]);
  const runesById = useMemo(() => new Map(runes.map((rune) => [rune.id, rune])), [runes]);
  const craftItems = game?.snapshot.craftItems ?? noCraftItems;
  const itemsById = useMemo(() => new Map(craftItems.map((item) => [item.id, item])), [craftItems]);
  const alwaysCrits = requirements?.alwaysCrits ?? false;

  /* Whose runes this monster may take is `rune-sources.ts`'s one rule; the search
     reads its answer and never the priority list, the pool or the switches. */
  const { runesOnOtherMonsters, includeHigherPriority } = settings;
  const withheld = useMemo(() => (preset && unitId !== ''
    ? withheldRunes(preset, unitId, priority, { runesOnOtherMonsters, includeHigherPriority }, runeLocks) : {}),
  [preset, unitId, priority, runesOnOtherMonsters, includeHigherPriority, runeLocks]);
  const includeApplies = preset !== undefined && includeHigherPriorityApplies(settings);
  const inScenario = preset?.kind === 'scenario';
  const unlisted = inScenario && unitId !== '' && !priority.includes(unitId);
  /* Where another deck of the pool holds a rune, so a build taking it names that
     deck — in Location, where the game's rune list does, else on hover. */
  const poolPlaces = useMemo(() => {
    if (!preset || preset.poolRunes.size === 0) return undefined;
    const names = new Map(presets.map((entry) => [entry.id, entry.name]));
    const listed = preset.content?.sharedPool?.runeListNames === 'holder';
    return new Map([...preset.poolRunes].map(([runeId, [holder]]) => [runeId,
      { ...holder, presetName: names.get(holder.presetId) ?? '', listed }]));
  }, [preset, presets]);
  const gemPreservationRoles = useMemo(() => {
    const lines = referenceLines(game?.data);
    return preferences.runeRoles.flatMap((role) => {
      const base = lines?.get(role.type)?.stats;
      return base ? [{ role, base }] : [];
    });
  }, [game, preferences.runeRoles]);
  const craftCredit = preferences.runePotential.craftCredit;
  const input = useMemo<RuneOptimizationInput | undefined>(() => (selected && question && (!settings.limitChanges || settings.maxChanges !== undefined) ? {
    unitId: selected.unitId, monster: selected.record, runes, locks, withheld, craftItems, requirements: question, settings,
    craftCredit, gemPreservationRoles,
  } : undefined), [selected, question, runes, locks, withheld, craftItems, settings, craftCredit, gemPreservationRoles]);
  const estimate = useMemo(() => (input ? estimateRuneOptimizationBuilds(input) : undefined), [input]);
  const trial = useRuneOptimizationWork(input, preferences.hardwareAcceleration, state === 'calculating');
  /* The question on screen. The account is never part of it: the player follows the
     table by moving, gemming, grinding and locking runes, and a sync or a lock that
     brings that back updates the builds (`rune-optimization-refresh.ts`). Listing
     fewer builds is the same table cut shorter. What the game sets — the team's
     sets and leads, the buildings, which runes the other monsters hold — is read
     from the account too, so it stays out of the key; the switches that decide
     whose runes may be taken are the user's and stay in, and so does the part of
     the priority list the search reads (`priorityRead`). */
  const { resultCount, ...searchSettings } = settings;
  const priorityKey = priorityRead(priority, unitId, { runesOnOtherMonsters, includeHigherPriority });
  const keyOf = (asked: RequirementsDraft | undefined) => {
    const ownPart = asked && { ...asked, teammateSets: undefined, leadRules: undefined, automaticLeadLines: undefined,
      buildings: undefined, leads: team.leads.scenario ? asked.leads : undefined,
      alwaysElementAdvantage: heldAdvantage !== undefined ? undefined : asked.alwaysElementAdvantage,
      combatModifiers: [
        ...buffStats.map((stat) => asked.combatModifiers?.buffs?.[stat] ?? false),
        ...manualBonusStats.map((stat) => asked.combatModifiers?.extra?.[stat] ?? 0),
      ],
    };
    return JSON.stringify({ presetId: activePresetId, unitId, requirements: ownPart, settings: searchSettings, priority: priorityKey,
      gemRoles: preferences.runeRoles, craftCredit: creditKey(craftCredit) });
  };
  const inputKey = keyOf(requirements);
  /* Two kinds of change (`AGENTS.md` §5). The question is the user's: a table shows
     only while the question on screen is the one it answers, and asking it again
     — the same monster, requirements and settings — shows it again without a
     search. The account is the game's, and `currentBuilds` follows it below. */
  const current = calculation !== undefined && calculation.unitId === unitId && calculation.presetId === activePresetId && selected ? calculation : undefined;
  const stale = current !== undefined && (current.inputKey !== inputKey || current.resultCount < resultCount);
  const shown = stale ? undefined : current;
  /* Once the user has asked again, the notice has been acted on. */
  const warnStale = stale && state !== 'calculating';
  /* A build is held to the requirements it was searched under — on screen only while
     they are the ones shown — and to the account as it is now: a sync that moves,
     gems or grinds a rune re-reads just the builds that hold it, and a build that
     no longer holds is dimmed and marked rather than dropped. */
  const tableAlwaysCritsCount = shown?.requirements.alwaysCrits;
  const tableLimits = useMemo(() => {
    if (tableAlwaysCritsCount === undefined || !requirements) return undefined;
    const withoutCriRate = (limits: Partial<Record<RankFigure, number>>) => {
      if (!alwaysCrits) return limits;
      const rest = { ...limits };
      delete rest.criRate;
      return rest;
    };
    return {
      targets: withoutCriRate(requirements.targets), ceilings: withoutCriRate(requirements.ceilings),
      builds: requirements.builds, slotMains: requirements.slotMains,
      allowBroken: requirements.allowBroken, allowIntangible: requirements.allowIntangible,
      alwaysCrits: tableAlwaysCritsCount,
      alwaysElementAdvantage: shown?.requirements.alwaysElementAdvantage ?? false,
      combatModifiers: shown?.requirements.combatModifiers,
      leads: shown?.requirements.leads,
      leadRules: shown?.requirements.leadRules,
      automaticLeadLines: shown?.requirements.automaticLeadLines,
      teammateSets,
      buildings,
    };
  }, [tableAlwaysCritsCount, requirements, alwaysCrits, shown, teammateSets, buildings]);
  const builds = useMemo(() => (shown && selected && tableLimits
    ? currentBuilds(shown.answer.builds.slice(0, resultCount), {
      unitId: selected.unitId, monster: selected.record, requirements: tableLimits, settings, craftCredit, withheld,
      before: { runes: shown.runes, items: shown.items },
      now: { runes: runesById, items: itemsById, locks },
    })
    : undefined), [shown, selected, tableLimits, resultCount, settings, craftCredit, withheld, runesById, itemsById, locks]);
  const sheetNow = useCallback((bonuses: RequirementsDraft) => (selected ? monsterStatSheet(selected.record, bonuses) : undefined), [selected]);
  const currentSheet = useMemo(() => requirements ? sheetNow(requirements) : undefined, [sheetNow, requirements]);
  /* The table's `Now` row is counted the way its builds were. */
  const tableNowFigures = useMemo(() => {
    const sheet = shown ? sheetNow({ ...shown.requirements, teammateSets, buildings }) : undefined;
    return sheet ? monsterStatTargetKeys.map((key) => sheet.figures[key]) : undefined;
  }, [sheetNow, shown, teammateSets, buildings]);
  const ownSets = useMemo(() => completedTeamSets(selected?.record.runes as Record<string, unknown>[] ?? []), [selected]);
  const currentBuild = selected ? runeBuildName(activeRuneSets(selected.record).map((set) => set.name)) : '';
  const currentMains = useMemo(() => {
    const engraved = Array.isArray(selected?.record.runes) ? selected.record.runes as unknown[] : [];
    const read = engraved.map(readRune).filter((rune): rune is Rune => rune !== null);
    return read.length === 0 ? '' : slotMainsOf(read);
  }, [selected]);
  /* A rune's main never changes under a Gem or a Grindstone, so the rune as the
     search read it names it even after it has left the account. */
  const mainOf = useCallback((runeId: string) => (current?.runes.get(runeId) ?? runesById.get(runeId))?.mainStatId,
    [current, runesById]);

  function change(update: (current: RequirementsDraft) => RequirementsDraft) {
    if (!requirements) return;
    setEdits({ presetId: activePresetId, unitId, requirements: update(requirements) });
  }
  const artifactAccuracy: ArtifactAccuracyChoice = {
    lines: artifactAccuracyLines,
    counted: requirements?.combatModifiers?.skillAccuracy,
    onCount: (skill) => change((state) => ({ ...state, combatModifiers: withSkillAccuracy(state.combatModifiers, skill) })),
  };

  function chooseMonster(next: string) {
    setUnitId(next);
    setEdits(null);
    setChosenBuild(null);
  }

  function openBuild(index: number, opener: HTMLElement) {
    buildOpener.current = opener;
    setChosenBuild(index);
    setShowingBuild(true);
  }

  function closeBuild() {
    setShowingBuild(false);
    const opener = buildOpener.current;
    buildOpener.current = null;
    if (opener?.isConnected) opener.focus();
  }

  /* `asked` is the question on screen, except when Rank by starts the search in the
     same event that changes it, before a render has carried the new figure into
     `input`. The trial measured the question on screen, so only that one may reuse
     its prepared pool or record its time. */
  async function calculate(asked: RuneOptimizationRequirements | undefined = question) {
    if (!input || !asked) return;
    const onScreen = asked === question;
    const searched = {
      presetId: activePresetId, unitId, requirements: asked, runes: runesById, items: itemsById, resultCount,
    };
    const id = ++searchId.current;
    trial.cancel();
    setState('calculating');
    setPhase('candidates');
    setError('');
    setProgress(0);
    setChosenBuild(null);
    const outcome = await optimizeRuneBuilds(onScreen ? input : { ...input, requirements: asked },
      preferences.hardwareAcceleration, setProgress, setPhase, onScreen ? trial.problem : undefined);
    /* A search replaced by a newer one leaves the page to it. */
    if (id !== searchId.current) return;
    if (outcome.status === 'superseded') { setState('idle'); return; }
    if (outcome.status === 'failed') { setError(outcome.message); setState('error'); return; }
    if (onScreen) trial.record(outcome.answer);
    setCalculation((previous) => ({ inputKey: keyOf(asked), answer: outcome.answer, ...searched, id: (previous?.id ?? 0) + 1 }));
    setState('idle');
  }

  function clearResults() {
    setCalculation(undefined);
    setChosenBuild(null);
    setError('');
    setState('idle');
  }

  /* The table holds only the best builds by one figure, so another figure is another
     question, answered by Calculate like any other (`AGENTS.md` §5). */
  function rankBy(figure: RankFigure | '') {
    if (!requirements || figure === '' || figure === requirements.rankBy) return;
    const next = { ...requirements, rankBy: figure };
    setEdits({ presetId: activePresetId, unitId, requirements: next });
  }

  if (!game) {
    return <WorkspacePage header={<OptimizationHeader />}>
      <section className="empty-state">
        <h2>Finds the rune builds that meet what a monster&apos;s profile asks for.</h2>
        <p className="next-step">Import your game data first. The search reads every rune you own, so there is nothing to combine without them.</p>
      </section>
    </WorkspacePage>;
  }

  const plan = runeOptimizationDepthPlans[settings.depth];
  const depthStep = runeOptimizationDepths.indexOf(settings.depth) + 1;
  const workWarning = !input ? { tone: null, text: 'Choose a monster to check the actual search.' }
    : trial.finished ? runeOptimizationFinishedWarning(trial.finished)
    : trial.failed ? { tone: null, text: 'Search trial unavailable. Completion time is uncertain.' }
      : runeOptimizationWorkWarning(trial.work, plan.seconds * 1000);
  const workDetails = trial.work ? `After reduction: ${trial.work.slots.join(' × ')} choices by slot; ${trial.work.physicalRunes} physical runes, ${trial.work.variants} end states; ${trial.work.figures} judged figures, ${trial.work.ceilings} ceilings; up to ${trial.work.freeSlots} slots without a required set. Gems, Grindstones, stock limits and Intangible follow this calculation's settings.` : undefined;
  const display = selected ? monsterPresentation(selected.masterId) : undefined;
  const area = areaFacts(preset, general, selected?.masterId);

  return <WorkspacePage header={<OptimizationHeader />}>
    <div className="rune-optimization">
      <div className="panel rune-optimization-monster-panel">
        <div className="filter-group rune-optimization-monster">
          <label className="filter-label" htmlFor="rune-optimization-preset">Preset</label>
          <Dropdown id="rune-optimization-preset" className="rune-optimization-preset-select" value={activePresetId}
            onChange={(event) => {
              const next = event.target.value;
              onSelectPreset(next);
              if (!presets.find((entry) => entry.id === next)?.members.includes(unitId)) setUnitId('');
              setEdits(null);
              setChosenBuild(null);
            }}>
            {presets.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </Dropdown>
          <label className="filter-label" htmlFor="rune-optimization-monster">Monster</label>
          {/* The portrait sits inside the field, at the start of the name it
              belongs to. Its box is there with no monster chosen too, so choosing
              one fills a space rather than pushing the name along (`AGENTS.md` §2). */}
          <div className="rune-optimization-monster-select">
            <MonsterPortrait imageFilename={display?.imageFilename} initial={display?.shortName ?? ''}
              name={selected?.name ?? ''} decorative />
            <Dropdown id="rune-optimization-monster" value={selected ? unitId : ''} placeholder={options.length ? 'Choose a monster' : 'No monsters in this preset'} disabled={!options.length}
              onChange={(event) => chooseMonster(event.target.value)}>
              {options.map((option, index) => <Fragment key={option.unitId}>
                {/* The priority list ends here and the alphabetical rest begins. */}
                {index > 0 && index === unlistedFrom && <SelectRule />}
                <option value={option.unitId}>{option.name}</option>
              </Fragment>)}
            </Dropdown>
          </div>
          {/* Both always on screen and only enabled when they have something to
              act on, so the panel keeps its height whether or not one is chosen.
              The profile and the way back to it sit side by side. */}
          <div className="rune-optimization-profile-row">
            <Button size="compact" className="rune-optimization-open-profile" disabled={!selected}
              aria-haspopup="dialog"
              onClick={(event) => {
                if (selected) onOpenMonster({ kind: 'copy', unitId: selected.unitId, masterId: selected.masterId }, event.currentTarget, activePresetId);
              }}>
              <PencilIcon /><span>Open profile</span>
            </Button>
            <Button size="compact" disabled={!edited} onClick={() => setEdits(null)}>Reset to profile</Button>
            <GameStatisticsButton size="compact" masterId={selected?.masterId} name={selected?.name ?? ''} onOpen={onOpenStatistics} />
          </div>
        </div>

        {/* How hard to look, beside the button that starts looking: these two are
            read at the moment of searching, and nowhere else on the page. */}
        <div className="rune-optimization-search">
          <div className="filter-group rune-optimization-depth">
            <div className="rune-optimization-depth-control">
              <label className="filter-label" htmlFor="rune-optimization-depth">Depth</label>
              <Input id="rune-optimization-depth" type="range" min="1" max="10" step="1" value={depthStep}
                aria-valuetext={`${depthStep} of 10. ${runeOptimizationDepthReach[settings.depth]}`}
                aria-describedby="rune-optimization-depth-estimate rune-optimization-work-warning"
                onChange={(event) => {
                  const step = event.currentTarget.valueAsNumber;
                  const depth = Number.isInteger(step) ? runeOptimizationDepths[step - 1] : undefined;
                  if (depth !== undefined) onUpdate({ depth });
                }} />
              <output htmlFor="rune-optimization-depth">{depthStep} / 10</output>
            </div>
            {/* Written for someone who has never seen the cut: how much the depth
                looks through, and the longest it may take — "up to", because most
                searches finish well inside it. */}
            <div id="rune-optimization-depth-estimate"><Provenance>{`${estimate === undefined
              ? runeOptimizationDepthReach[settings.depth]
              : `Before reduction: around ${roughCount(estimate, general)} combinations`} · search up to ${plan.seconds < 60
              ? `${plan.seconds} s` : `${plan.seconds / 60} min`}`}</Provenance></div>
            <p id="rune-optimization-work-warning" className="rune-optimization-work-warning type-caption"
              role="status" data-tone={workWarning.tone ?? 'neutral'} title={workDetails}>
              {workWarning.text || '\u00a0'}
            </p>
          </div>
          <div className="rune-optimization-count-rank">
            {/* The two ways out to the preset, one above the other in the quiet
                box, ahead of the list's own settings: its page, and its team in
                an overlay. Always there, and only enabled once there is
                something to open: a preset, and for Speed Tuning a team. */}
            <div className="rune-optimization-shortcuts">
              <InlineButton className="rune-optimization-preset" disabled={!preset}
                aria-label={preset ? `Preset page for ${preset.name}` : 'Preset page'}
                onClick={() => { if (preset) onEditPreset(preset.id); }}>Preset</InlineButton>
              <InlineButton className="rune-optimization-speed" disabled={!tunable} aria-haspopup="dialog"
                aria-label={preset ? `Speed tuning for ${preset.name}` : 'Speed tuning'}
                title={tunable ? undefined : 'Only a preset with monsters has a team to tune.'}
                onClick={(event) => { if (tunable) onTuneSpeed(activePresetId, event.currentTarget); }}>Speed tuning</InlineButton>
            </div>
            {/* Named above its options as Rank by is above its list, so the two
                settings of one row read the same way. */}
            <div className="filter-group rune-optimization-count">
              <span className="filter-label" id="rune-optimization-count-label">Builds listed</span>
              <div className="radio-line-options" role="radiogroup" aria-labelledby="rune-optimization-count-label">
                {runeOptimizationResultCounts.map((count) => <label className="radio-chip" key={count}>
                  <Input type="radio" name="rune-optimization-count" value={count} checked={settings.resultCount === count}
                    onChange={() => onUpdate({ resultCount: count })} />
                  <span>{count}</span>
                </label>)}
              </div>
            </div>
            <div className="filter-group rune-optimization-rank">
              <label className="filter-label" htmlFor="rune-optimization-rank">Rank by</label>
              <Dropdown id="rune-optimization-rank" value={requirements?.rankBy ?? ''}
                placeholder={!requirements ? 'Choose a monster' : unranked ? 'Choose a figure' : undefined} disabled={!requirements}
                aria-invalid={unranked || undefined}
                onChange={(event) => rankBy(event.target.value as RankFigure | '')}>
                {monsterStatTargetKeys.map((key) => <option key={key} value={key}>{figureLabels[key]}</option>)}
              </Dropdown>
              <Provenance>{requirements && profile && unranked ? 'The profile names none' : ''}</Provenance>
            </div>
          </div>
        </div>

        {/* Cancelling a search keeps the builds it has found so far: a stopped
            search has a real answer, unlike the other calculations, which have
            only the one from before. */}
        <CalculationActions className="rune-optimization-actions" busy={state === 'calculating'} canCalculate={input !== undefined}
          calculateTitle={unranked ? 'No sort order yet. Choose a figure in Rank by.' : undefined}
          onCalculate={() => void calculate()} onCancel={() => stopRuneOptimization()}
          canClear={current !== undefined || state === 'error'} onClear={clearResults}
          status={state === 'calculating'
            ? <CalculationNote tone="busy">{searchPhaseWords[phase]} {phase === 'searching' ? `${formatNumber(Math.round(progress * 100), general)} %` : ''}</CalculationNote>
            : state === 'error'
              ? <CalculationNote tone="failed">{error}</CalculationNote>
              : shown
                ? <CalculationStatus twoLines durationMs={shown.answer.durationMs} backend={shown.answer.backend} general={general}
                  detail={`${formatNumber(shown.answer.combinations, general)} builds checked · ${formatNumber(shown.answer.report.runes, general)} runes considered`} />
                : <CalculationNote>{selected ? 'Not calculated yet.' : ''}</CalculationNote>}
          /* Always in the panel and only shown when it applies, so nothing beside
             it moves (`AGENTS.md` §2). */
          notice={<p className="rune-optimization-stale" role="status" data-shown={warnStale ? 'true' : undefined}
            aria-hidden={warnStale ? undefined : true}>
            {calculationOutdated.title} {calculationOutdated.detail}
          </p>} />
      </div>

      {selected && requirements && profile && <section className="panel rune-optimization-requirements"
        aria-label="Requirements for this calculation">
        <div className="rune-optimization-question">
          <div className="filter-group rune-optimization-builds">
            <span className="filter-label">Builds</span>
            <RuneBuildField chosen={requirements.builds}
              onChange={(next) => change((state) => ({ ...state, builds: next }))} />
            <Provenance>{profile.requirements.builds.length === 0 ? 'The profile names no build, so any will do' : ''}</Provenance>
          </div>
          <div className="rune-optimization-slot-row">
            {runeSlotKeys.map((key) => <div className="filter-group rune-optimization-slot" key={key}>
              <span className="filter-label">Slot {slotNumbers[key]}</span>
              <RuneSlotMainField slot={slotNumbers[key]} options={runeSlotMainsBySlot[key]}
                chosen={requirements.slotMains[key]} className="rune-optimization-slot-field"
                onChange={(next) => change((state) => ({ ...state, slotMains: { ...state.slotMains, [key]: next } }))} />
            </div>)}
          </div>
          <div className="filter-group rune-optimization-targets" role="group" aria-label="Stats">
            <span className="filter-label">Stats</span>
            <div className="stat-ranges">
              {monsterStatTargetKeys.map((key) => {
                /* A monster that always crits is never asked for CRI Rate, so the
                   fields say so by standing still rather than by vanishing. */
                const crits = key === 'criRate' && alwaysCrits;
                const limit = (end: 'targets' | 'ceilings') => (raw: string) => {
                  const value = readTargetField(key, raw);
                  change((state) => {
                    const limits = { ...state[end] };
                    if (value === undefined) delete limits[key];
                    else limits[key] = value;
                    return { ...state, [end]: limits };
                  });
                };
                return <StatRangeField key={key} figure={key} label={figureLabels[key]}
                  atLeast={requirements.targets[key]} atMost={requirements.ceilings[key]}
                  onAtLeast={limit('targets')} onAtMost={limit('ceilings')}
                  disabled={crits} title={crits ? 'Always crits, so no CRI Rate is needed' : undefined}
                  current={<FigureNow figure={key} sheet={currentSheet} bonuses={requirements} ownSets={ownSets}
                    monster={selected?.record} general={general} />} />;
              })}
            </div>
          </div>
          {/* What the fight adds, as the profile states it and changeable here for
              this calculation alone. A preset's leads are its leaders' and are only
              read; Scenario's may be changed like any other answer. */}
          <div className="rune-optimization-fight">
            <div className="filter-group" role="group" aria-label="Settings">
              <span className="filter-label">Settings</span>
              <CheckboxRow label="Always crits" checked={requirements.alwaysCrits}
                onChange={(checked) => change((state) => ({ ...state, alwaysCrits: checked }))} />
              <CheckboxRow label="Always element advantage" checked={requirements.alwaysElementAdvantage}
                disabled={heldAdvantage !== undefined} title={heldAdvantage}
                onChange={(checked) => change((state) => ({ ...state, alwaysElementAdvantage: checked }))} />
              <CheckboxRow label="Allow broken sets" checked={requirements.allowBroken}
                onChange={(checked) => change((state) => ({ ...state, allowBroken: checked }))} />
              <CheckboxRow label="Allow Intangible runes" checked={requirements.allowIntangible}
                onChange={(checked) => change((state) => ({ ...state, allowIntangible: checked }))} />
              <Provenance />
            </div>
            <div className="filter-group">
              <div className="rune-optimization-leads-head">
                <span className="filter-label">Leads and bonuses</span>
                <span className="overlay-provenance"><ArtifactAccuracyCaption choice={artifactAccuracy} /></span>
              </div>
              {team.leads.scenario
                ? <LeadFields values={withoutAutomaticLeads(requirements.leads ?? {}, team.leads.bonuses)} reading={team.leads} names={leaderNames}
                  artifactAccuracy={artifactAccuracy} general={general}
                  onChange={(stat, value) => change((state) => {
                  const leads = withoutAutomaticLeads(state.leads ?? {}, team.leads.bonuses);
                  if (value === undefined) delete leads[stat];
                  else leads[stat] = value;
                  return { ...state, leads: withAutomaticLeads(leads, team.leads.bonuses) };
                })} />
                : <TeamLeads reading={team.leads} names={leaderNames} artifactAccuracy={artifactAccuracy} general={general} />}
              <Provenance />
            </div>
            <div className="filter-group rune-optimization-area">
              <span className="filter-label" title={area.heading}>{area.heading}</span>
              <AreaLines facts={area} general={general} reserveThresholdRows />
            </div>
            <div className="filter-group">
              <span className="filter-label">Buffs</span>
              <CombatBuffFields value={requirements.combatModifiers} toggleClassName="checkbox-row"
                onChange={(combatModifiers) => change((state) => ({ ...state, combatModifiers }))} />
            </div>
            <div className="filter-group">
              <span className="filter-label">Custom bonuses</span>
              <CustomBonusFields value={requirements.combatModifiers}
                onChange={(combatModifiers) => change((state) => ({ ...state, combatModifiers }))} />
            </div>
          </div>
        </div>

        <aside className="rune-optimization-settings" aria-label="Settings">
          <div className="filter-group rune-optimization-sources">
            <span className="filter-label">Selection</span>
            {/* Scenario is no preset, so the switch names it. Both wordings hold
                their room, so choosing another preset moves nothing. */}
            <CheckboxRow label={<LabelSwap showing={inScenario ? 'scenario' : 'preset'} faces={{
              preset: 'Only runes not engraved in preset', scenario: 'Only runes not already engraved in Scenario',
            }} />} checked={!settings.runesOnOtherMonsters}
              onChange={(inventoryOnly) => onUpdate({ runesOnOtherMonsters: !inventoryOnly })} />
            <CheckboxRow label="Just fill in empty slots" checked={settings.fillEmptySlotsOnly}
              onChange={(fillEmptySlotsOnly) => onUpdate({ fillEmptySlotsOnly })} />
            {/* Nothing to include while only free runes are taken; the stored
                choice is kept for when it applies again. A monster off Scenario's
                list outranks no one, so for it the switch opens every engraved
                rune and says so. */}
            <CheckboxRow label={<LabelSwap showing={unlisted ? 'unlisted' : 'ranked'} faces={{
              ranked: 'Include runes from higher-priority monsters', unlisted: 'Include runes already engraved in Scenario',
            }} />} checked={includeApplies && settings.includeHigherPriority}
              onChange={(include) => onUpdate({ includeHigherPriority: include })} disabled={!includeApplies} />
            <div className="rune-optimization-change-limit">
              <label className="checkbox-row">
                <Input type="checkbox" aria-label="Limit changes" checked={settings.limitChanges}
                  onChange={(event) => onUpdate({ limitChanges: event.target.checked })} />
                <span>Max</span>
              </label>
              <Input className="stat-range-input" type="number" min={1} max={6} step={1}
                aria-label="Maximum changes" placeholder="1–6" required={settings.limitChanges} aria-invalid={settings.limitChanges && settings.maxChanges === undefined} value={settings.maxChanges ?? ''} disabled={!settings.limitChanges}
                onChange={(event) => {
                  const raw = event.target.value;
                  const value = raw === '' ? undefined : Number(raw);
                  if (value === undefined || (Number.isInteger(value) && value >= 1 && value <= 6)) onUpdate({ maxChanges: value });
                }} />
              <span>changes</span>
            </div>
          </div>
          <div className="filter-group rune-optimization-adjustments">
            <span className="filter-label">Adjustments</span>
            <CheckboxRow label="Count unfinished runes at their +15 main stat" checked={settings.unfinishedAtMaximum}
              onChange={(unfinishedAtMaximum) => onUpdate({ unfinishedAtMaximum })} />
            <CheckboxRow label="Slot 1/3/5 only counts at +12" checked={settings.oddSlotsAtTwelve}
              disabled={!settings.unfinishedAtMaximum}
              onChange={(oddSlotsAtTwelve) => onUpdate({ oddSlotsAtTwelve })} />
          </div>
          <div className="filter-group rune-optimization-items">
            <span className="filter-label">Gems/Grinds</span>
            <CheckboxRow label="Allow Immemorial Gems and Grindstones" checked={settings.allowImmemorial}
              onChange={(allowImmemorial) => onUpdate({ allowImmemorial })} />
            <CheckboxRow label="Allow changing a gemmed stat" checked={settings.allowGemStatChange}
              disabled={settings.gems === 'none'}
              onChange={(allowGemStatChange) => onUpdate({ allowGemStatChange })} />
            <CheckboxRow label="Can gem away speed" checked={settings.allowGemSpeedRemoval}
              disabled={settings.gems === 'none'}
              onChange={(allowGemSpeedRemoval) => onUpdate({ allowGemSpeedRemoval })} />
          </div>
          <CraftSetting legend="Gems" name="rune-optimization-gems" use={settings.gems} assumed={craftCredit.gem}
            roll={settings.gemRollAssumption}
            onUse={(gems) => onUpdate({ gems })} onRoll={(gemRollAssumption) => onUpdate({ gemRollAssumption })} />
          <CraftSetting legend="Grindstones" name="rune-optimization-grinds" use={settings.grinds} assumed={craftCredit.grind}
            roll={settings.grindRollAssumption}
            onUse={(grinds) => onUpdate({ grinds })} onRoll={(grindRollAssumption) => onUpdate({ grindRollAssumption })} />
        </aside>
      </section>}

      {calculation && calculation.unitId === unitId && !selected && state !== 'calculating' && <p className="notice warning" role="status">
        This monster is no longer in the account, so its builds have nowhere to go. Choose another monster.
      </p>}
      {shown && !shown.answer.complete && <p className="notice warning" role="status">
        {shown.answer.stoppedBy === 'user'
          ? 'The search was stopped. The builds it found are kept below.'
          : 'The search reached its time limit. The builds it found are kept below.'}
        {' '}The remaining combinations have not been ruled out.
      </p>}

      {shown && builds && selected && tableNowFigures && <Results key={shown.id} answer={shown.answer} builds={builds} rankBy={shown.requirements.rankBy}
        currentBuild={currentBuild} currentMains={currentMains} currentFigures={tableNowFigures} general={general}
        describe={describeBuild} mainOf={mainOf}
        chosen={chosenBuild} onChoose={openBuild} />}
    </div>

    {builds && showingBuild && chosenBuild !== null && builds[chosenBuild] && <RuneBuildOverlay
      index={chosenBuild} buildName={buildNameOf(builds[chosenBuild].runes.map((rune) => rune.setId))}
      moves={builds[chosenBuild].moves} runes={builds[chosenBuild].runes}
      followable={buildFollowable(builds[chosenBuild])}
      runesById={runesById} presetId={activePresetId} loadedPlacements={game?.localChanges?.firstObservedPlacements?.[activePresetId]} scenarioPlaces={scenarioPlaces} poolPlaces={poolPlaces} monster={buildMonster} engravedOn={(id) => monstersByUnitId.get(id)}
      general={general} canEngrave={canEngrave || preset?.kind === 'own'} onEngrave={(engraveUnitId) => {
        if (!shown || !tableLimits || !game) return Promise.reject(new Error('This build is no longer available.'));
        return onEngrave(activePresetId, engraveUnitId, {
          accountId: game.snapshot.accountId, questionKey: engravingQuestionKey(preferences, presets, activePresetId, engraveUnitId),
          build: shown.answer.builds[chosenBuild], requirements: tableLimits,
          before: { runes: shown.runes, items: shown.items },
        });
      }}
      lockOf={(runeId) => (preset ? runeLockOf(runeLocks, runeLockScope(preset), buildMonster.unitId, runeId) : undefined)}
      onLock={(runeId, lock) => onLock(activePresetId, buildMonster.unitId, runeId, lock)}
      onClose={closeBuild} onOpenRune={onOpenRune} onOpenMonster={onOpenMonster} />}
  </WorkspacePage>;
}

function OptimizationHeader() {
  return <PageHeader title="Rune Optimization"
    tagline="Six slots, thousands of runes. Let your computer do the arithmetic so you can go back to pretending it was intuition." />;
}

function CraftSetting({ legend, name, use, assumed, roll, onUse, onRoll }: {
  legend: string;
  name: string;
  use: CraftUse;
  /** Settings' craft credit for this kind: what *Theoretical* spends. */
  assumed: CraftAssumption;
  roll: CraftRollAssumption;
  onUse: (use: CraftUse) => void;
  onRoll: (roll: CraftRollAssumption) => void;
}) {
  /* The theoretical item is Settings' and only shown here; the roll is a held item's,
     so it answers only for Owned only. Both stay mounted and change tone or disable,
     so no choice can close up the row under the click (`AGENTS.md` §2). */
  const theoretical = assumed.grade === 'none' ? 'None'
    : `${assumed.grade} · ${craftRollLabels[assumed.roll]}`;
  const rounded = assumed.grade === 'none' ? ''
    : `, rounded ${craftRoundingLabels[assumed.rounding].toLowerCase()}`;
  return <div className={`filter-group rune-optimization-craft ${name}`}>
    <RadioLine name={name} legend={legend} current={use}
      options={craftUses.map((value) => ({ value, label: craftUseLabels[value] }))} onChange={onUse} />
    <div className="rune-optimization-craft-choices">
      <output className={use === 'theoretical' ? 'rune-optimization-craft-assumed active' : 'rune-optimization-craft-assumed'}
        aria-label={`${legend}: theoretical item`}
        title={`Theoretical: ${theoretical}${rounded}. Set in Settings › Gems & Grindstones.`}>
        {theoretical}
      </output>
      <Dropdown aria-label={`${legend}: roll`} value={roll} disabled={use !== 'owned'}
        onChange={(event) => onRoll(event.target.value as CraftRollAssumption)}>
        {craftRollAssumptions.map((entry) => <option key={entry} value={entry}>{craftRollLabels[entry]} roll</option>)}
      </Dropdown>
    </div>
  </div>;
}

/**
 * One figure as Rune Optimization shows it: a stat as the monster's panel has it
 * with what the fight adds after it, a composite as the fight has it. The range
 * above and the search both read the fight's figure, which is the two together.
 */
/* A buff leaves a fight's ATK, DEF or SPD in tenths of a point; ranking and
   ranges read the exact figure, and the table shows the whole point. */
function formatFigure(value: number, general: Preferences['general']): string {
  return formatNumber(Math.round(value), general);
}

function FigureNow({ figure, sheet, bonuses, ownSets, monster, general }: {
  figure: RankFigure;
  sheet: MonsterStatSheet | undefined;
  bonuses: CombatBonuses;
  ownSets: TeammateSets;
  monster: GameRecord | undefined;
  general: Preferences['general'];
}) {
  if (!isStatFigure(figure)) return <>{sheet ? formatNumber(sheet.figures[figure], general) : '—'}</>;
  return <>
    {sheet ? formatNumber(sheet.display[figure], general) : '—'}
    <FightAdditionText stat={figure} general={general}
      addition={sheet ? fightAddition(figure, sheet.display[figure], sheet.figures[figure], bonuses, ownSets, monster) : null} />
  </>;
}

function SlotMains({ mains }: { mains: string }) {
  return <span className="rune-optimization-build-mains" title="Slot 2, 4 and 6 main stats">({mains})</span>;
}

/* The table reads every figure as the fight has it and nothing else: the line
   under the ranges says what the fight adds, the table compares the totals. */
function Results({ answer, builds, rankBy, currentBuild, currentMains, currentFigures, general, describe, mainOf, chosen, onChoose }: {
  answer: RuneOptimizationAnswer;
  builds: readonly CurrentBuild[];
  rankBy: RankFigure;
  currentBuild: string;
  /** Slots 2, 4 and 6's mains as engraved now; empty where no rune is. */
  currentMains: string;
  currentFigures: readonly number[];
  general: Preferences['general'];
  /** What changed under a build since the search, in words; empty where nothing did. */
  describe: (build: CurrentBuild) => string;
  mainOf: (runeId: string) => number | undefined;
  chosen: number | null;
  onChoose: (index: number, opener: HTMLElement) => void;
}) {
  /* The table keeps the search's objectives after a sync changes its figures.
     Another primary figure still needs another search: this table is a shortlist. */
  const rows = useMemo<ResultRow[]>(() => {
    const rank = figureIndex(rankBy);
    return builds.map((build, index) => ({
      index, build, name: buildNameOf(build.runes.map((rune) => rune.setId)), issue: describe(build),
      mains: slotMainsOf(build.runes.map((rune) => ({ slot: rune.slot, mainStatId: mainOf(rune.runeId) }))),
    })).sort((left, right) => (left.build.figures && right.build.figures
      ? compareRankedFigures(left.build.figures, right.build.figures, rank, answer.tieBreakers)
      : Number(right.build.figures !== null) - Number(left.build.figures !== null)) || left.index - right.index);
  }, [answer.tieBreakers, builds, describe, mainOf, rankBy]);
  const columns = useMemo(() => [
    { key: 'index', label: '#', align: 'left' as const },
    { key: 'build', label: 'Build', align: 'left' as const },
    { key: 'moves', label: 'Changes', align: 'right' as const },
    ...monsterStatTargetKeys.map((key) => ({ key, label: figureLabels[key], align: 'right' as const })),
  ], []);
  const cell = columnClasses(columns);
  const slots = answer.report.slots;

  return <section className="rune-optimization-results" aria-labelledby="rune-optimization-results-title">
    <h3 id="rune-optimization-results-title" className="type-heading">Builds</h3>
    <table className="grid-table rune-optimization-table" aria-label="Rune builds">
      <TableColumnGroup columns={runeOptimizationTableColumns} />
      {/* The ranked column reads as a sorted one does elsewhere — clear ink and a
          direction mark — but is no button. Every heading holds the mark's space,
          so the next search ranking another column moves no label (`AGENTS.md` §2). */}
      <thead><tr>{columns.map((column) => {
        const ranked = column.key === rankBy;
        const mark = <SortMark direction={ranked ? 'descending' : 'none'} />;
        return <th key={column.key} scope="col" className={cell(column.key)} aria-sort={ranked ? 'descending' : undefined}>
          <span className="rank-heading" data-ranked={ranked ? 'true' : undefined}>
            {sortMarkSide(column.align) === 'before' && mark}
            <span className="rank-heading-label">{column.label}</span>
            {sortMarkSide(column.align) === 'after' && mark}
          </span>
        </th>;
      })}</tr></thead>
      <tbody>
        <tr className="rune-optimization-current">
          <td className={cell('index')}>Now</td>
          <td className={cell('build')}>
            <span className="rune-optimization-build-name">
              <span className="rune-optimization-build-text">{currentBuild || 'No runes engraved'}</span>
              {currentMains && <SlotMains mains={currentMains} />}
            </span>
          </td>
          <td className={cell('moves')}>—</td>
          {monsterStatTargetKeys.map((key) => <td key={key} className={cell(key)}>
            {formatFigure(currentFigures[figureIndex(key)], general)}
          </td>)}
        </tr>
        {rows.length === 0 &&<tr><td className="table-empty-state" colSpan={columns.length}>
          {!answer.complete
            ? 'No build found before the search stopped. This does not rule out a build that meets your requirements. Try greater depth or narrower requirements.'
            : slots.some((slot) => slot.kept === 0)
            ? `No build meets every requirement. No rune can fill slot ${slots.filter((slot) => slot.kept === 0).map((slot) => slot.slot).join(', ')} under these requirements. Widen the stat ranges, slot mains or builds.`
            : answer.report.keep !== null
              ? 'No build found in this guided shortlist. Try greater depth or widen the requirements.'
              : 'No build meets every requirement. Lower a target, or allow more builds.'}
        </td></tr>}
        {/* The whole row opens the build; the number is the same way in for the
            keyboard, and the element focus returns to when the overlay closes. */}
        {/* A build that no longer holds keeps its row, dimmed and marked, so the
            reader does not lose the one they were following. */}
        {rows.map((row) => <tr key={row.index} data-chosen={chosen === row.index ? 'true' : undefined}
          data-stale={row.issue === '' ? undefined : 'true'}
          onClick={(event) => onChoose(row.index, event.currentTarget.querySelector('button') ?? event.currentTarget)}>
          <td className={cell('index')}>
            <button type="button" className="rune-optimization-choose" aria-haspopup="dialog"
              aria-label={`Show build ${row.index + 1}`} onClick={(event) => { event.stopPropagation(); onChoose(row.index, event.currentTarget); }}>
              {row.index + 1}
            </button>
          </td>
          <td className={cell('build')}>
            <span className="rune-optimization-build-name">
              <span className="rune-optimization-build-text">{row.name}</span>
              <SlotMains mains={row.mains} />
              <FigureMarks marks={buildIssueMarks(row.issue)} reserve={1} />
            </span>
          </td>
          <td className={cell('moves')}>{formatNumber(row.build.moves, general)}</td>
          {monsterStatTargetKeys.map((key) => <td key={key} className={cell(key)}
            title={row.build.figures === null ? 'A rune in this build is no longer in the account' : undefined}>
            {row.build.figures === null ? '—' : formatFigure(row.build.figures[figureIndex(key)], general)}
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </section>;
}
