import { buffStats, manualBonusMaximum, manualBonusStats, readCombatStatModifiers,
  readManualBonusField, statBuffLabels } from '../../domain/combat/combat-stat-modifiers';
import type { CombatStatModifiers } from '../../domain/combat/combat-stat-modifiers';
import { statLabels } from '../../domain/shared/stat-labels';
import { Input } from '../../ui/forms/fields';

type ModifierFieldsProps = {
  value: CombatStatModifiers | undefined;
  onChange: (value: CombatStatModifiers | undefined) => void;
};

/**
 * The four buffs, two by two. Only the controls: each page heads the block the
 * way it heads its other settings, so the buffs take the look of the switches
 * above them instead of one of their own. `toggleClassName` is that page's
 * switch class.
 */
export function CombatBuffFields({ value, onChange, toggleClassName }: ModifierFieldsProps & { toggleClassName: string }) {
  return <div className="combat-buffs" role="group" aria-label="Buffs">
    {buffStats.map((stat) => <label key={stat} className={toggleClassName}>
      <Input type="checkbox" checked={value?.buffs?.[stat] ?? false}
        onChange={(event) => onChange(readCombatStatModifiers({
          ...value, buffs: { ...value?.buffs, [stat]: event.target.checked },
        }))} />
      <span>{statBuffLabels[stat]}</span>
    </label>)}
  </div>;
}

/**
 * The custom bonuses in the lead fields' own lines — name, field, percent sign —
 * so the two kinds of typed percentage read as one family and line up column for
 * column with the leads above them.
 */
export function CustomBonusFields({ value, onChange }: ModifierFieldsProps) {
  return <div className="overlay-leads-fields combat-bonus-fields" role="group" aria-label="Custom bonuses">
    <div className="overlay-lead-grid">
      {manualBonusStats.map((stat) => <label className="overlay-lead" key={stat}
        title={stat === 'atk' ? 'Adds a percentage of combat ATK before buffs' : 'Adds percentage points'}>
        <span>{statLabels[stat]}</span>
        <Input type="number" min={0} max={manualBonusMaximum} step={1} inputMode="numeric"
          aria-label={`Custom ${statLabels[stat]} bonus (%)`}
          placeholder="—"
          value={value?.extra?.[stat] ?? ''}
          onChange={(event) => onChange(readCombatStatModifiers({
            ...value, extra: { ...value?.extra, [stat]: readManualBonusField(event.target.value) },
          }))} />
        <span aria-hidden="true">%</span>
      </label>)}
    </div>
  </div>;
}
