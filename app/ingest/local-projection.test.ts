import { describe, expect, it } from 'vitest';
import fixture from '../../tests/fixtures/rune-optimization-account.json';
import { createImportedGame, readStoredGame, storedGame, validateGameFile, withAccountSnapshot } from './game-export';
import { engraveImportedGame } from '../domain/placements/engrave-rune-build';
import { addToGamePreset, deleteGamePreset, leadGamePreset, removeFromGamePreset } from '../domain/placements/game-preset-edits';
import { readPresets, scenarioPresetId } from '../domain/placements/presets';
import { carryWorldGuildDefensePriority, presetPriorityOf } from '../domain/profiles/monster-priority';

function account() {
  const data = { ...structuredClone(fixture), deck_list: [
    { deck_type: 1, deck_seq: 1, unit_id_list: [11, 12], leader_unit_id: 11 },
    { deck_type: 1, deck_seq: 2, unit_id_list: [12, 11], leader_unit_id: 12 },
  ] };
  return createImportedGame('fixture.json', data, validateGameFile(data));
}

describe('immutable observations and local projections', () => {
  it('retains a chosen attack-deck leader when the observation omitted its leader field', () => {
    const data = { ...structuredClone(fixture), deck_list: [{ deck_type: 1, deck_seq: 1, unit_id_list: [11, 12] }] };
    const original = createImportedGame('no-leader.json', data, validateGameFile(data));
    const preset = readPresets(original.data, []).find((entry) => entry.id === 'deck-1-1')!;
    const changed = withAccountSnapshot(leadGamePreset(original, preset, '12'));
    const restored = readStoredGame(storedGame(changed))!;
    expect(readPresets(restored.data, []).find((entry) => entry.id === preset.id)?.leaderUnitId).toBe('12');
    expect((storedGame(restored).data.deck_list as Array<Record<string, unknown>>)[0]).not.toHaveProperty('leader_unit_id');
  });
  it('keeps Scenario, deck engraving, leadership and deletion separate from observed facts across restore', () => {
    const original = account();
    const observation = original.observation;
    const originalJson = JSON.stringify(observation);
    const runeIds = original.snapshot.runes.filter((rune) => rune.occupiedId === '11').map((rune) => rune.id);
    const preset = (id: string, game = original) => readPresets(game.data, []).find((entry) => entry.id === id)!;
    let changed = engraveImportedGame(original, preset(scenarioPresetId), '12', runeIds);
    changed = engraveImportedGame(changed, preset('deck-1-1', changed), '11', runeIds);
    changed = leadGamePreset(changed, preset('deck-1-1', changed), '12');
    changed = deleteGamePreset(changed, preset('deck-1-2', changed));
    const effective = withAccountSnapshot(changed);
    const stored = storedGame(effective);
    expect(JSON.stringify(observation)).toBe(originalJson);
    expect(Object.isFrozen(observation)).toBe(true);
    expect(stored.data).toBe(observation);
    expect(stored.localChanges?.scenarioRuneOwners).toBeDefined();
    expect(stored.localChanges?.gamePresets?.['deck-1-1']).toBeDefined();
    expect(stored.localChanges?.gamePresets?.['deck-1-2']).toBeNull();
    const restored = readStoredGame(structuredClone(stored))!;
    expect(restored.data).toEqual(effective.data);
    expect(restored.snapshot.runes).toEqual(effective.snapshot.runes);
    expect(restored.observation).toEqual(observation);
    expect(storedGame(restored)).toEqual(stored);
  });

  it('restores Siege Battle defenses by deck ID with their leaders and shared engravings', () => {
    const gear = (unit_id: number, rune_id_list: number[] = []) => ({ unit_id, rune_id_list, artifact_id_list: [] });
    const data = {
      ...structuredClone(fixture),
      guildsiege_defense_deck_unit_list: [
        { deck_id: 90, wizard_id: 7, unit_id_list: [11, 12, 0] },
        { deck_id: 12, wizard_id: 7, unit_id_list: [12] },
      ],
      guildsiege_defense_deck_equip_list: {
        90: { deck_id: 90, wizard_id: 7, equip: [gear(11), gear(12)] },
        12: { deck_id: 12, wizard_id: 7, equip: [gear(12, [5001])] },
      },
    };
    const original = createImportedGame('siege.json', data, validateGameFile(data));
    const defenseId = 'siege-defense-90';
    const otherId = 'siege-defense-12';
    const presetsOf = (game = original) => readPresets(game.data, []);
    const preset = (id: string, game = original) => presetsOf(game).find((entry) => entry.id === id)!;
    expect(preset(defenseId).name).toBe('Siege Battle Defense 1');
    expect(preset(otherId).name).toBe('Siege Battle Defense 2');
    expect(preset(defenseId).leaderUnitId).toBe('11');
    expect(preset(defenseId).runesOf.get('11')).toEqual([]);
    expect(preset(defenseId).poolRunes.get('5001')?.[0]?.presetId).toBe(otherId);

    let changed = engraveImportedGame(original, preset(defenseId), '11', ['5001']);
    expect(preset(otherId, changed).runesOf.get('12')).toEqual([]);
    const scenario = preset(scenarioPresetId);
    changed = removeFromGamePreset(changed, preset(defenseId, changed), '12');
    changed = addToGamePreset(changed, preset(defenseId, changed), scenario, '12');
    changed = leadGamePreset(changed, preset(defenseId, changed), '12');
    changed = deleteGamePreset(changed, preset(otherId, changed));

    const effective = withAccountSnapshot(changed);
    const stored = storedGame(effective);
    expect(stored.data).toBe(original.observation);
    const restored = readStoredGame(structuredClone(stored))!;
    expect(restored.data).toEqual(effective.data);
    expect(preset(defenseId, restored).leaderUnitId).toBe('12');
    expect(preset(defenseId, restored).runesOf.get('11')).toEqual(['5001']);
    expect(preset(otherId, restored)).toBeUndefined();

    const empty = { ...data, guildsiege_defense_deck_unit_list: [], guildsiege_defense_deck_equip_list: [] };
    expect(readPresets(empty, []).filter((entry) => entry.content?.id === 'siege-defense')).toEqual([]);
    expect(validateGameFile({ ...data, guildsiege_defense_deck_equip_list: [] }).valid).toBe(false);
  });

  it('keeps World Guild Battle defense rounds, blank engravings and local edits separate from attack', () => {
    const data = {
      ...structuredClone(fixture),
      deck_list: [{ deck_type: 2, deck_seq: 1, unit_id_list: [11] }],
      world_guild_defense_decks: [
        { deck_id: 91, round: 5, unit_id_list: [12], equip: [{ unit_id: 12, rune_id_list: [], artifact_id_list: [] }] },
        { deck_id: 92, round: 1, unit_id_list: [0, 0, 0], equip: [] },
      ],
    };
    const original = createImportedGame('world-guild.json', data, validateGameFile(data));
    const presets = readPresets(original.data, []);
    const defenses = presets.filter((entry) => entry.content?.id === 'world-guild-defense');
    expect(defenses.map((entry) => entry.name)).toEqual(['World Guild Battle Defense 1', 'World Guild Battle Defense 5']);
    expect(defenses[1].runesOf.get('12')).toEqual([]);
    expect(defenses[1].pool).toBe('pool:world-guild-defense');
    expect(validateGameFile({ ...data, world_guild_defense_decks: [{ ...data.world_guild_defense_decks[0], equip: [] }] }).valid).toBe(false);

    const scenario = presets.find((entry) => entry.id === scenarioPresetId)!;
    const changed = withAccountSnapshot(addToGamePreset(original, defenses[0], scenario, '11'));
    const restored = readStoredGame(storedGame(changed))!;
    const restoredPresets = readPresets(restored.data, []);
    const first = restoredPresets.find((entry) => entry.id === 'world-guild-defense-round-1');
    expect(first?.leaderUnitId).toBe('11');
    expect(first?.savesGear).toBe(true);
    expect(first?.runesOf.get('11')).toEqual(scenario.runesOf.get('11'));
    expect(restored.data.deck_list).toEqual(data.deck_list);

    const saved = { ...restored.data, world_guild_defense_decks: [
      { ...data.world_guild_defense_decks[0], deck_id: 93 },
      data.world_guild_defense_decks[1],
    ] };
    const savedRound = readPresets(saved, []).find((entry) => entry.id === defenses[1].id)!;
    expect(savedRound.deck?.source).toMatchObject({ deckId: 93, number: 5 });
    const priorOrder = { 'world-guild-defense-91': ['12'], 'world-guild-defense-99': ['23'], 'deck-2-1': ['11'] };
    const carried = carryWorldGuildDefensePriority(priorOrder, original.data, saved);
    expect(carried).toEqual({ 'world-guild-defense-round-5': ['12'], 'world-guild-defense-99': ['23'], 'deck-2-1': ['11'] });
    expect(presetPriorityOf(savedRound, [], carried)).toEqual(['12']);
  });

  it('drops a malformed local context without losing other contexts or rune choices', () => {
    const original = account();
    const stored = storedGame(original);
    const restored = readStoredGame({ ...stored, localChanges: {
      gamePresets: { 'deck-1-1': { positions: 'bad' }, 'deck-1-2': null },
      scenarioRuneOwners: { '5001': '12' },
    } })!;
    expect(readPresets(restored.data, []).some((preset) => preset.id === 'deck-1-1')).toBe(true);
    expect(readPresets(restored.data, []).some((preset) => preset.id === 'deck-1-2')).toBe(false);
    expect(restored.snapshot.runes.find((rune) => rune.id === '5001')?.occupiedId).toBe('12');
  });

  it('rebuilds capture metadata even when the physical collections have not changed', () => {
    const original = account();
    const coverage = { complete: false, misses: [{ command: 'test', cause: 'unread' as const }] };
    const current = withAccountSnapshot({ ...original, fileName: 'second.json', importedAt: '2026-11-14T00:00:00Z', coverage });
    expect(current.snapshot.source).toEqual({ kind: 'file', fileName: 'second.json' });
    expect(current.snapshot.coverage).toEqual(coverage);
    expect(current.snapshot.importedAt).toBe('2026-11-14T00:00:00Z');
  });
});
