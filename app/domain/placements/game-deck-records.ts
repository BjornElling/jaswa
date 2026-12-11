import type { GameRecord } from '../account/game-record';
import { isRecord } from '../profiles/preference-reading';

const arenaDefenseFields = {
  'arena-defense': 'defense_deck_info',
  'interserver-defense': 'server_arena_defense_deck_info',
} as const;

const siegeUnits = 'guildsiege_defense_deck_unit_list';
const siegeGear = 'guildsiege_defense_deck_equip_list';
const worldGuildDefenses = 'world_guild_defense_decks';

type NumberedDefense = { kind: 'siege-defense' | 'world-guild-defense'; deckId: number; number: number };

export type DeckSource =
  | { kind: 'deck'; deckType: number; deckSequence: number }
  | { kind: keyof typeof arenaDefenseFields }
  | NumberedDefense;

export type GameDeck = { key: string; source: DeckSource; record: GameRecord };

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Enumerate the attack decks and each source of saved defenses. */
export function gameDecks(data: GameRecord): GameDeck[] {
  if (data.deck_list !== undefined && !Array.isArray(data.deck_list)) {
    throw new Error('This account contains an invalid Deck Preset list.');
  }
  const keys = new Set<string>();
  const attacks = Array.isArray(data.deck_list) ? data.deck_list : [];
  const result = attacks.map((record): GameDeck => {
    if (!isRecord(record)) throw new Error('This account contains an invalid Deck Preset.');
    const { deck_type: deckType, deck_seq: deckSequence } = record;
    if (!positiveInteger(deckType) || !positiveInteger(deckSequence)) {
      throw new Error('This account contains an invalid Deck Preset identity.');
    }
    const key = `deck-${deckType}-${deckSequence}`;
    if (keys.has(key)) throw new Error('This account contains duplicate Deck Preset identities.');
    keys.add(key);
    return { key, source: { kind: 'deck', deckType, deckSequence }, record };
  });

  for (const kind of Object.keys(arenaDefenseFields) as (keyof typeof arenaDefenseFields)[]) {
    const record = data[arenaDefenseFields[kind]];
    if (record === undefined || record === null) continue;
    if (!isRecord(record)) throw new Error('This account contains an invalid Arena defense preset.');
    result.push({ key: kind, source: { kind }, record });
  }

  const teams = data[siegeUnits];
  const gear = data[siegeGear];
  const gearById = isRecord(gear) ? gear : {};
  if (teams !== undefined && !Array.isArray(teams)
    || gear !== undefined && !isRecord(gear) && !(Array.isArray(gear) && gear.length === 0)) {
    throw new Error('This account contains an invalid Siege Battle defense list.');
  }
  const seen = new Set<string>();
  for (const [index, team] of (Array.isArray(teams) ? teams : []).entries()) {
    if (!isRecord(team) || !positiveInteger(team.deck_id) || seen.has(String(team.deck_id))
      || !Array.isArray(team.unit_id_list) || team.unit_id_list.length > 3
      || team.unit_id_list.some((unit) => unit !== 0 && !positiveInteger(unit))) {
      throw new Error('This account contains a malformed or repeated Siege Battle defense.');
    }
    const id = String(team.deck_id);
    const engraving = gearById[id];
    if (!isRecord(engraving) || engraving.deck_id !== team.deck_id || engraving.wizard_id !== team.wizard_id
      || !Array.isArray(engraving.equip)) {
      throw new Error('A Siege Battle defense is missing its matching engravings.');
    }
    seen.add(id);
    result.push({
      key: `siege-defense-${id}`,
      source: { kind: 'siege-defense', deckId: team.deck_id, number: index + 1 },
      record: { ...team, equip: engraving.equip },
    });
  }
  if (Object.keys(gearById).some((id) => !seen.has(id))) {
    throw new Error('Siege Battle defense engravings have no matching team.');
  }
  const worldGuild = data[worldGuildDefenses];
  if (worldGuild !== undefined && !Array.isArray(worldGuild)) {
    throw new Error('This account contains an invalid World Guild Battle defense list.');
  }
  const worldGuildRounds = new Set<number>();
  const worldGuildIds = new Set<number>();
  const worldGuildDecks: (GameDeck & { source: NumberedDefense })[] = [];
  for (const team of worldGuild ?? []) {
    if (!isRecord(team) || !positiveInteger(team.deck_id) || !positiveInteger(team.round)
      || worldGuildRounds.has(team.round) || worldGuildIds.has(team.deck_id)
      || !Array.isArray(team.unit_id_list) || team.unit_id_list.length > 3
      || team.unit_id_list.some((unit) => unit !== 0 && !positiveInteger(unit)) || !Array.isArray(team.equip)) {
      throw new Error('This account contains a malformed or repeated World Guild Battle defense.');
    }
    // Saving a round can allocate a new server deck ID for the same slot.
    const key = `world-guild-defense-round-${team.round}`;
    worldGuildIds.add(team.deck_id);
    worldGuildRounds.add(team.round);
    worldGuildDecks.push({ key, source: { kind: 'world-guild-defense', deckId: team.deck_id, number: team.round }, record: team });
  }
  result.push(...worldGuildDecks.sort((a, b) => a.source.number - b.source.number));
  return result;
}

/** Rewrite the local copy in the shape read from the game. */
export function replaceGameDeck(data: GameRecord, source: DeckSource, replacement: GameRecord | null): GameRecord {
  if (source.kind === 'deck') {
    const decks = Array.isArray(data.deck_list) ? data.deck_list : [];
    return { ...data, deck_list: decks.flatMap((deck) =>
      isRecord(deck) && deck.deck_type === source.deckType && deck.deck_seq === source.deckSequence
        ? replacement ? [replacement] : [] : [deck]) };
  }
  const next = { ...data };
  if (source.kind === 'world-guild-defense') {
    const teams = data[worldGuildDefenses];
    if (!Array.isArray(teams)) throw new Error('This World Guild Battle defense is not in the import.');
    next[worldGuildDefenses] = teams.flatMap((team) =>
      isRecord(team) && team.round === source.number ? replacement ? [replacement] : [] : [team]);
    return next;
  }
  if (source.kind === 'siege-defense') {
    const teams = data[siegeUnits];
    const gear = data[siegeGear];
    if (!Array.isArray(teams) || !isRecord(gear)) throw new Error('This Siege Battle defense is not in the import.');
    const id = String(source.deckId);
    const engravings = { ...gear };
    if (replacement) {
      const { equip, ...team } = replacement;
      next[siegeUnits] = teams.map((entry) => isRecord(entry) && entry.deck_id === source.deckId ? team : entry);
      engravings[id] = { ...(gear[id] as GameRecord), equip };
    } else {
      next[siegeUnits] = teams.filter((entry) => !isRecord(entry) || entry.deck_id !== source.deckId);
      delete engravings[id];
    }
    next[siegeGear] = engravings;
    return next;
  }
  const field = arenaDefenseFields[source.kind];
  if (replacement) next[field] = replacement;
  else delete next[field];
  return next;
}
