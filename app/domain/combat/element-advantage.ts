/**
 * Which element has advantage over which, and the areas where that is settled
 * before the fight: an area whose every enemy is one element.
 *
 * Water beats Fire, Fire beats Wind and Wind beats Water; Light and Dark each
 * beat the other. The CRI Rate advantage adds is `monster-stats.ts`
 * `elementAdvantageLift`.
 */
import type { PresetContent } from '../placements/preset-contents';
import { pveAreaElement, pveAreaOf } from '../reference/pve-stages';
import type { PveElement } from '../reference/pve-stages';
import { elementName } from '../runes/rune-sets';

type Element = Exclude<PveElement, 'Pure'>;

const beats: Readonly<Record<Element, Element>> = {
  Water: 'Fire', Fire: 'Wind', Wind: 'Water', Light: 'Dark', Dark: 'Light',
};

/** Why a copy always has element advantage in an area, where it does. */
export type AreaElementAdvantage = { area: string; enemy: Element };

/**
 * Species whose own passive gives every attack element advantage, in every
 * fight: Water Ifrit and Theomars, its awakened form ("Elemental King": "Always
 * gains attribute advantage when attacking an enemy"). Read off every skill
 * Swarfarm lists on December 13, 2026. No other skill qualifies: Bael, Kassandra,
 * Eleni, Cichlid, the two Fire and Dark Gojos and Werners, Zenitsu and Qilin
 * Slasher have it on one skill only; Mayasura and Odin only once a stack is full;
 * Hwoarang and Taebaek only when attacked, which lends their own hits nothing.
 */
const ownElementAdvantage: ReadonlyMap<string, string> = new Map([
  ['19201', 'Elemental King'], ['19211', 'Elemental King'],
]);

/**
 * Why the switch is held, for its title; none where the profile decides it. A
 * species' own passive holds it everywhere, Scenario included; an area's one
 * element holds it in that area's presets.
 */
export function elementAdvantageHeld(team: { elementAdvantage: AreaElementAdvantage | null }, masterId: unknown): string | undefined {
  const passive = ownElementAdvantage.get(String(masterId ?? ''));
  if (passive !== undefined) return `${passive} gives every attack element advantage`;
  const held = team.elementAdvantage;
  return held ? `Every monster in ${held.area} is ${held.enemy}` : undefined;
}

/**
 * Whether a monster of `attribute` always has element advantage in a content:
 * only where the PvE database finds one element in every enemy of every floor
 * there (`pve-stages.ts` `pveAreaElement`), and the monster's element beats it.
 */
export function areaElementAdvantage(content: PresetContent | null, attribute: unknown): AreaElementAdvantage | null {
  const area = pveAreaOf(content?.id);
  if (content === null || area === undefined) return null;
  const enemy = pveAreaElement(area);
  const own = elementName(attribute) as Element | undefined;
  return enemy !== undefined && own !== undefined && beats[own] === enemy ? { area: content.name, enemy } : null;
}
