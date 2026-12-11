import type { GameRecord } from '../account/game-record';
import { readRune } from '../runes/runes';
import { normalShrineRecords } from '../account/sealed-shrine-storage';
import { gameDecks } from './game-deck-records';
import type { DeckSource } from './game-deck-records';

/** What one monster of a deck carries in that deck. */
export type DeckGear = { runeIds: readonly string[]; artifactIds: readonly string[] };

export type DeckPreset = {
  /** Stable identity across the account. */
  key: string;
  source: DeckSource;
  /** The deck's monsters in the order the game lists them. */
  members: readonly string[];
  /** Whose leader skill the deck runs, `null` for none. Always a member. */
  leaderUnitId: string | null;
  /**
   * Whether the deck saved its monsters' runes and artifacts, or only the
   * monsters. A deck that did not runs each monster on its Scenario gear.
   */
  savesGear: boolean;
  gear: ReadonlyMap<string, DeckGear>;
  runeOwnerById: ReadonlyMap<string, string>;
  artifactOwnerById: ReadonlyMap<string, string>;
  /** A saved deck can name a rune, artifact or monster the account no longer owns. Keep that fact visible. */
  missingRuneIds: readonly string[];
  missingArtifactIds: readonly string[];
  missingUnitIds: readonly string[];
};

function record(value: unknown): value is GameRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function positiveId(value: unknown): string | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? String(value) : null;
}

function runeRecords(data: GameRecord): GameRecord[] {
  const units = Array.isArray(data.unit_list) ? data.unit_list : [];
  return [
    ...(Array.isArray(data.runes) ? data.runes : []),
    ...units.flatMap((unit) => record(unit) && Array.isArray(unit.runes) ? unit.runes : []),
  ].filter(record);
}

type Owned = {
  runes: ReadonlyMap<string, number>;
  artifacts: ReadonlySet<string>;
  units: ReadonlySet<string>;
  /** The roster and the Normal Sealed Shrine: every monster a deck can still show. */
  held: ReadonlySet<string>;
};

function ownedItems(data: GameRecord): Owned {
  const runes = new Map<string, number>();
  for (const source of runeRecords(data)) {
    const rune = readRune(source);
    if (!rune) throw new Error('This account contains a rune JASWA cannot read.');
    runes.set(rune.id, rune.slot);
  }
  const artifacts = new Set(
    [...(Array.isArray(data.artifacts) ? data.artifacts : []),
      ...(Array.isArray(data.unit_list) ? data.unit_list : []).flatMap((unit) => record(unit) && Array.isArray(unit.artifacts) ? unit.artifacts : [])]
      .filter(record).map((artifact) => positiveId(artifact.rid)).filter((id): id is string => id !== null),
  );
  /* Only the roster: a monster in the Normal Sealed Shrine can stand in a saved
     deck (v9.2.0 replaced the shrine's own temporary engravings with presets),
     but no page reads its stats or gear from there, so counting it as owned
     made it a member every figure skipped in silence. It is missing here as it
     is from a preset built in JASWA, and the Presets page names it. */
  const units = new Set((Array.isArray(data.unit_list) ? data.unit_list : [])
    .filter(record).map((unit) => positiveId(unit.unit_id)).filter((id): id is string => id !== null));
  const held = new Set([...units, ...normalShrineRecords(data).map((unit) => positiveId(unit.unit_id))
    .filter((id): id is string => id !== null)]);
  return { runes, artifacts, units, held };
}

/* A deck lists its monsters in fixed positions and writes `0` for an empty
   one. The Interserver defense writes each position as `{pos_id, unit_id}`. */
function readMembers(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('This account contains a Deck Preset without a monster list.');
  const members: string[] = [];
  for (const entry of value) {
    const raw = record(entry) ? entry.unit_id : entry;
    if (raw === 0) continue;
    const unitId = positiveId(raw);
    if (unitId === null || members.includes(unitId)) {
      throw new Error('This account contains a Deck Preset with an invalid or repeated monster.');
    }
    members.push(unitId);
  }
  return members;
}

/**
 * One saved deck. Its runes and artifacts belong to the deck, never to the
 * item itself: one rune may sit on different monsters in different decks
 * (`DECK-PRESETS.md` §1, rule 3), but only once within this one.
 */
function readDeck(source: GameRecord, deckSource: DeckSource, key: string, listed: string[], leader: unknown, owned: Owned): DeckPreset {
  const listedLeader = leader === undefined || leader === 0 ? null : positiveId(leader);
  if (leader !== undefined && leader !== 0 && (listedLeader === null || !listed.includes(listedLeader))) {
    throw new Error('This account contains a Deck Preset whose leader is not one of its monsters.');
  }
  /* A monster the account no longer holds anywhere — sold, or spent as
     material — keeps its place in the export's deck, but the game's Attack
     Deck screen shows that position empty: a Labyrinth Explode deck 2 holding
     only such a monster is five empty slots in the game (the developer's
     screenshot, November 7, 2026). So the position is read as the game shows
     it — empty, with its leader skill and its engravings gone. A Normal
     Sealed Shrine monster is still held and stays a member (rule 10). */
  const members = listed.filter((unitId) => owned.held.has(unitId));
  const leaderUnitId = listedLeader !== null && members.includes(listedLeader) ? listedLeader : null;
  if (source.equip !== null && source.equip !== undefined && !Array.isArray(source.equip)) {
    throw new Error('This account contains an invalid Deck Preset engravings list.');
  }
  const entries = Array.isArray(source.equip) ? source.equip : [];
  const gear = new Map<string, DeckGear>();
  const runeOwnerById = new Map<string, string>();
  const artifactOwnerById = new Map<string, string>();
  const missingRuneIds: string[] = [];
  const missingArtifactIds: string[] = [];
  /* Every entry is checked, a gone member's too, so a deck contradicting
     itself is refused whichever of its monsters still exist. */
  const geared = new Set<string>();
  const seenRunes = new Set<string>();
  const seenArtifacts = new Set<string>();
  for (const entry of entries) {
    if (!record(entry) || !Array.isArray(entry.rune_id_list)
      || entry.artifact_id_list !== undefined && !Array.isArray(entry.artifact_id_list)) {
      throw new Error('This account contains invalid Deck Preset engravings.');
    }
    const unitId = positiveId(entry.unit_id);
    if (unitId === null) throw new Error('This Deck Preset engraves gear on an invalid monster ID.');
    if (!listed.includes(unitId) || geared.has(unitId)) {
      throw new Error('This Deck Preset engraves gear on a monster outside the preset, or twice on one.');
    }
    geared.add(unitId);
    const shown = members.includes(unitId);
    const slots = new Set<number>();
    const runeIds: string[] = [];
    for (const value of entry.rune_id_list) {
      const runeId = positiveId(value);
      if (runeId === null || seenRunes.has(runeId)) {
        throw new Error('This Deck Preset assigns a rune more than once or has an invalid rune ID.');
      }
      seenRunes.add(runeId);
      runeIds.push(runeId);
      const slot = owned.runes.get(runeId);
      if (slot !== undefined && slots.has(slot)) {
        throw new Error('This Deck Preset assigns two runes to one monster slot.');
      }
      if (slot !== undefined) slots.add(slot);
    }
    const artifactIds: string[] = [];
    for (const value of Array.isArray(entry.artifact_id_list) ? entry.artifact_id_list : []) {
      const artifactId = positiveId(value);
      if (artifactId === null || seenArtifacts.has(artifactId)) {
        throw new Error('This Deck Preset assigns an artifact more than once or has an invalid artifact ID.');
      }
      seenArtifacts.add(artifactId);
      artifactIds.push(artifactId);
    }
    if (!shown) continue;
    for (const runeId of runeIds) {
      runeOwnerById.set(runeId, unitId);
      if (!owned.runes.has(runeId)) missingRuneIds.push(runeId);
    }
    for (const artifactId of artifactIds) {
      artifactOwnerById.set(artifactId, unitId);
      if (!owned.artifacts.has(artifactId)) missingArtifactIds.push(artifactId);
    }
    gear.set(unitId, { runeIds, artifactIds });
  }
  const missingUnitIds = members.filter((unitId) => !owned.units.has(unitId));
  /* The game saves a deck's gear for all of its monsters or for none. A deck
     that saved some would leave the rest neither on their own gear nor on the
     deck's, and JASWA will not guess which the game means. */
  const savesGear = gear.size > 0;
  if (deckSource.kind === 'siege-defense' && members.some((unitId) => !geared.has(unitId))) {
    throw new Error('A Siege Battle defense is missing saved engravings for one or more monsters.');
  }
  if (deckSource.kind === 'world-guild-defense' && listed.some((unitId) => !geared.has(unitId))) {
    throw new Error('A World Guild Battle defense is missing saved engravings for one or more monsters.');
  }
  if (savesGear && members.some((unitId) => owned.units.has(unitId) && !gear.has(unitId))) {
    throw new Error('This Deck Preset saves engravings for some of its monsters but not all.');
  }
  return { key, source: deckSource, members, leaderUnitId, savesGear, gear,
    runeOwnerById, artifactOwnerById, missingRuneIds, missingArtifactIds, missingUnitIds };
}

/** Every saved deck the account holds, attack and defense alike. */
export function readDeckPresets(data: GameRecord): DeckPreset[] {
  const owned = ownedItems(data);
  return gameDecks(data).flatMap(({ key, source, record }) => {
    const listed = readMembers(record.unit_id_list);
    // The defense screen shows the leader in the first position.
    const leader = source.kind === 'deck' ? record.leader_unit_id : Number(listed[0] ?? 0);
    const deck = readDeck(record, source, key, listed, leader, owned);
    /* A deck whose every monster is gone is an empty slot on the game's screen.
       An explicitly saved empty deck remains available to fill. */
    return source.kind === 'deck' && deck.members.length === 0 && listed.length > 0 ? [] : [deck];
  });
}
