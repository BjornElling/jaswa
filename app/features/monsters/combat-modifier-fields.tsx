import { buffStats, manualBonusMaximum, manualBonusStats, readCombatStatModifiers,
  readManualBonusField, statBuffLabels } from '../../domain/combat/combat-stat-modifiers';
import type { CombatStatModifiers } from '../../domain/combat/combat-stat-modifiers';
import { statLabels } from '../../domain/shared/stat-labels';
import { CheckboxRow } from '../../ui/form-controls';
import { Input } from '../../ui/forms/fields';

export function CombatModifierFields({ value, onChange }: {
  value: CombatStatModifiers | undefined;
  onChange: (value: CombatStatModifiers | undefined) => void;
}) {
  return <div className="combat-modifiers">
    <div className="filter-group" role="group" aria-label="Buffs">
      <span className="filter-label">Buffs</span>
      <div className="combat-buffs">
        {buffStats.map((stat) => <CheckboxRow key={stat} label={statBuffLabels[stat]}
          checked={value?.buffs?.[stat] ?? false}
          onChange={(checked) => onChange(readCombatStatModifiers({
            ...value, buffs: { ...value?.buffs, [stat]: checked },
          }))} />)}
      </div>
    </div>
    <div className="filter-group" role="group" aria-label="Custom bonuses">
      <span className="filter-label">Custom bonuses</span>
      <div className="combat-bonus-fields">
        {manualBonusStats.map((stat) => <label className="combat-bonus-field" key={stat}>
          <span>{statLabels[stat]}</span>
          <span className="combat-bonus-input">
            <Input type="number" min={0} max={manualBonusMaximum} step={1} inputMode="numeric"
              aria-label={`Custom ${statLabels[stat]} bonus (%)`}
              title={stat === 'atk' ? 'Adds a percentage of combat ATK before buffs' : 'Adds percentage points'}
              placeholder="—"
              value={value?.extra?.[stat] ?? ''}
              onChange={(event) => onChange(readCombatStatModifiers({
                ...value, extra: { ...value?.extra, [stat]: readManualBonusField(event.target.value) },
              }))} />
            <span aria-hidden="true">%</span>
          </span>
        </label>)}
      </div>
    </div>
  </div>;
}
