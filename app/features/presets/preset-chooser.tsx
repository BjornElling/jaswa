import { useMemo } from 'react';
import { Dropdown } from '../../ui/dropdown';
import { PresetTeamPicker } from './preset-team-picker';
import type { TeamChoice } from './preset-team-picker';
import type { GameRecord } from '../../domain/account/game-record';
import { monsterPresentation } from '../../domain/monsters/monster-catalog';
import { monsterCopyNames } from '../../domain/monsters/monster-names';
import { profilesIn } from '../../domain/profiles/monster-preferences';
import { warmMonsterPortraits } from '../../ui/gear/monster-portrait-image';
import { choiceOfArea, choiceOfTab } from '../../domain/placements/preset-choice';
import type { PresetChoice, ResolvedPresetChoice } from '../../domain/placements/preset-choice';
import { accountItems } from '../../domain/placements/presets';
import type { Preset, PresetMenuTab } from '../../domain/placements/presets';
import { presetIssueMarks } from '../../domain/shared/figure-marks';
import { presetIssues } from '../../domain/speed/preset-issues';
import { monstersByUnitId } from '../../domain/speed/speed-team';
import type { AccountSnapshot } from '../../domain/account/account-snapshot';
import type { Preferences } from '../../domain/model';

/**
 * **Content, Area, Preset** — the one way a preset is chosen in JASWA. The
 * game's tab, then the content of its menu, then which of its presets: twenty
 * Arena Attack decks in one flat menu buried the one being looked for. Scenario
 * is a content of one and is chosen from Content outright.
 *
 * The three fields are drawn as a fragment, each with its own grid area
 * (`preset-choice-content`, `-area`, `-preset`), so a page can set a field of its
 * own beside them in the same grid, as Presets sets *Add mon* beside Preset.
 * Every field is always on the page and only disabled where there is nothing
 * to choose, so a choice moves nothing beside it (AGENTS.md §2).
 */
export function PresetChooser({ idPrefix, menu, choice, presets, monsters, gameData, snapshot, preferences, onChoose }: {
  /** Prefixes the three fields' ids, which their labels point at. */
  idPrefix: string;
  /** `presetMenu`, or `heldPresetMenu` on a page that only reads presets. */
  menu: readonly PresetMenuTab[];
  choice: ResolvedPresetChoice;
  /** Every preset: a battle's other decks lend a team their leads. */
  presets: readonly Preset[];
  monsters: readonly GameRecord[];
  gameData: GameRecord | undefined;
  snapshot: AccountSnapshot | undefined;
  preferences: Pick<Preferences, 'monsterPreferences' | 'speedTuning'>;
  onChoose: (next: PresetChoice) => void;
}) {
  const { tab, area, preset } = choice;
  const onScenario = tab === menu[0];
  const { monsterPreferences, speedTuning } = preferences;
  const items = useMemo(() => accountItems(gameData), [gameData]);
  const totem = snapshot?.skyTribeTotem;
  const totemPercent = totem?.state === 'built' ? totem.percent : 0;
  /* Team faces share the nickname stated for their area. Only the area shown is
     judged: each team's speed verdict runs the turn clock. */
  const teams = useMemo<TeamChoice[]>(() => {
    if (onScenario) return [];
    const byUnit = monstersByUnitId(monsters);
    return area.presets.map((entry) => {
      const names = monsterCopyNames(monsters, profilesIn(monsterPreferences, entry.profileScope));
      const nameOf = (unitId: string) => names[unitId]?.name ?? unitId;
      const marks = presetIssueMarks(presetIssues({ preset: entry, presets, tuning: speedTuning, monsterById: byUnit, items, totemPercent, nameOf }));
      return { id: entry.id, name: entry.name, marks, faces: entry.members.map((unitId) => {
        const monster = byUnit.get(unitId);
        const display = monster ? monsterPresentation(monster.unit_master_id) : undefined;
        return { key: unitId, name: monster ? nameOf(unitId) : 'Not in this import',
          imageFilename: display?.imageFilename, initial: display?.shortName ?? '?' };
      }) };
    });
  }, [onScenario, area, presets, monsters, items, totemPercent, monsterPreferences, speedTuning]);

  function chooseTab(label: string) {
    const next = menu.find((entry) => entry.label === label);
    if (next && next !== tab) onChoose(choiceOfTab(next));
  }

  function chooseArea(label: string) {
    const next = tab.areas.find((entry) => entry.label === label);
    if (next && next !== area) onChoose(choiceOfArea(tab, next));
  }

  function warmTeams() {
    warmMonsterPortraits(teams.flatMap((team) => team.faces.map((face) => face.imageFilename)));
  }

  return <>
    <div className="filter-group preset-choice-field preset-choice-content">
      <label className="filter-label" htmlFor={`${idPrefix}-content`}>Content</label>
      <Dropdown id={`${idPrefix}-content`} className="preset-choice-select" value={tab.label}
        onChange={(event) => chooseTab(event.target.value)}>
        {menu.map((entry) => <option key={entry.label} value={entry.label}>{entry.label}</option>)}
      </Dropdown>
    </div>
    <div className="filter-group preset-choice-field preset-choice-area">
      <label className="filter-label" htmlFor={`${idPrefix}-area`}>Area</label>
      <Dropdown id={`${idPrefix}-area`} className="preset-choice-select" value={area.label}
        disabled={tab.areas.length < 2} onChange={(event) => chooseArea(event.target.value)}>
        {tab.areas.map((entry) => <option key={entry.label} value={entry.label}>{entry.label}</option>)}
      </Dropdown>
    </div>
    <div className="filter-group preset-choice-field preset-choice-preset">
      <label className="filter-label" htmlFor={`${idPrefix}-preset`}>Preset</label>
      <PresetTeamPicker id={`${idPrefix}-preset`} teams={teams} value={preset && preset.kind !== 'scenario' ? preset.id : ''}
        teamSize={area.content?.teamSize ?? 0} placeholder="Choose preset" disabled={teams.length === 0} onOpen={warmTeams}
        onChange={(presetId) => onChoose({ tab: tab.label, area: area.label, presetId })} />
    </div>
  </>;
}
