/**
 * The places a team can be tuned for, and what the game puts against it there.
 *
 * Every deck that meets another player's — Arena, Siege Battle and World Guild
 * Battle, attack and defense alike — is tuned against a hypothetical enemy the
 * page derives from the team itself; a Cairos dungeon
 * against the enemies of its hardest floor, read from the PvE database
 * (`pve-stages.ts`).
 *
 * Every other content is tuned for its own turn order alone, and its area still
 * decides which leader skills count, so its combat speeds are the game's.
 */
import { fastestEnemyOn, hardestPveFloor } from '../reference/pve-stages';
import type { SpeedArea, TickRule } from './speed-tick';

export type DungeonId = 'giants' | 'dragons' | 'necropolis' | 'spiritual' | 'steel' | 'punisher' | 'magic';
/** A content without enemy data, by area: the other dungeons, guild content, the raids, and a preset not yet named. */
export type OpenContentId = 'other-dungeon' | 'guild' | 'raid' | 'unnamed';
/** A deck that meets another player's, as an attack or as a defense (`SpeedContent.side`). */
export type PlayerContentId = 'arena' | 'arena-defense' | 'siege' | 'siege-defense' | 'world-guild' | 'world-guild-defense';
export type SpeedContentId = PlayerContentId | DungeonId | OpenContentId;

/**
 * What is set against the team. `worst-case` is another player's team, whose
 * speeds nobody knows in advance, so the page reads the fastest enemy that
 * still cannot take the first turn (`SPEED-TICK-CANONICAL.md` §6); `stages` is
 * a floor's known enemies; `none` is the team's own turn order alone. The one
 * place a reader asks which kind of opponent a content has, so Arena, Siege
 * Battle and World Guild Battle share every line of the worst-case reading and
 * its wording.
 */
export type SpeedOpponent = 'worst-case' | 'stages' | 'none';

/** One stage of a dungeon floor: its enemies' combat speeds, resistance percents and game monster ids, in one order. */
export type DungeonStage = { fastest: number; speeds: readonly number[]; resists: readonly number[]; monsters: readonly number[] };

export type SpeedContent = {
  id: SpeedContentId;
  name: string;
  area: SpeedArea;
  /** How big a tick is there (`tickPercentOf`). */
  tick: TickRule;
  /** The team the enemy data was read for, `null` where there is none: the preset's content then decides. */
  teamSize: number | null;
  /**
   * What is set against the team (`SpeedOpponent`). A team the user says is
   * not speed tuned is read as facing nothing, wherever it fights; its own
   * turn order is judged all the same.
   */
  opponent: SpeedOpponent;
  /**
   * Whether the user's team attacks or defends. The attacker wins a tie at
   * equal start speed (`SPEED-TICK-CANONICAL.md` §3.2), so a defense deck's
   * worst-case enemy stands one combat speed under its first mover and wins
   * every tie at equal start speed. Only a defense deck defends.
   */
  side: 'attack' | 'defense';
  /** The floor the stages come from, as the game names it — `Abyss Hard`, `B10` — or `null` without stages. */
  floorName: string | null;
  stages: readonly DungeonStage[];
};

/* An arena deck: four monsters, in every arena the game runs. A guild battle
   deck — Siege Battle or World Guild Battle — holds three. */
const arenaTeamSize = 4;
const guildBattleTeamSize = 3;

const dungeonNames: Record<DungeonId, string> = {
  giants: "Giant's Keep",
  dragons: "Dragon's Lair",
  necropolis: 'Necropolis',
  spiritual: 'Spiritual Realm',
  steel: 'Steel Fortress',
  punisher: "Punisher's Crypt",
  magic: 'Hall of Magic',
};

export const dungeonIds = Object.keys(dungeonNames) as DungeonId[];

function dungeonContent(id: DungeonId): SpeedContent {
  const floor = hardestPveFloor(id);
  /* A dungeon the database does not cover is a defect in the database, not a
     dungeon to tune against nothing: the page would report every team as
     uninterruptible. Failing here fails the build's verification instead. A
     Ticks lane is named by its monster, so an enemy without one fails too. */
  if (!floor) throw new Error(`The PvE database has no ${dungeonNames[id]} floor.`);
  const stages = floor.waves.map((wave) => {
    const monsters = wave.map((enemy) => enemy.monster);
    if (monsters.some((monster) => monster === null)) throw new Error(`The PvE database's ${dungeonNames[id]} ${floor.name} has an enemy without a monster.`);
    if (wave.some((enemy) => enemy.speed === null || enemy.resistance === null)) {
      throw new Error(`The PvE database's ${dungeonNames[id]} ${floor.name} has an enemy without a speed or Resistance.`);
    }
    const speeds = wave.map((enemy) => enemy.speed as number);
    return { fastest: Math.max(...speeds), speeds,
      resists: wave.map((enemy) => enemy.resistance as number), monsters: monsters as number[] };
  });
  return {
    id,
    name: dungeonNames[id],
    area: 'dungeon',
    tick: 'standard',
    teamSize: floor.teamSize,
    opponent: 'stages',
    side: 'attack',
    floorName: floor.name,
    stages,
  };
}

function openContent(id: OpenContentId, name: string, area: SpeedArea, tick: TickRule = 'standard'): SpeedContent {
  return { id, name, area, tick, teamSize: null, opponent: 'none', side: 'attack', floorName: null, stages: [] };
}

function playerContent(id: PlayerContentId, name: string, area: SpeedArea, teamSize: number, side: SpeedContent['side']): SpeedContent {
  return { id, name, area, tick: 'standard', teamSize, opponent: 'worst-case', side, floorName: null, stages: [] };
}

export const speedContents: readonly SpeedContent[] = [
  playerContent('arena', 'Arena', 'arena', arenaTeamSize, 'attack'),
  playerContent('arena-defense', 'Arena Defense', 'arena', arenaTeamSize, 'defense'),
  /* A guild battle deck meets another guild's, as an arena deck meets another
     player's: the same worst case, read in the guild area, where Guild leads
     count and Arena leads do not. */
  playerContent('siege', 'Siege Battle', 'guild', guildBattleTeamSize, 'attack'),
  playerContent('siege-defense', 'Siege Battle Defense', 'guild', guildBattleTeamSize, 'defense'),
  playerContent('world-guild', 'World Guild Battle', 'guild', guildBattleTeamSize, 'attack'),
  playerContent('world-guild-defense', 'World Guild Battle Defense', 'guild', guildBattleTeamSize, 'defense'),
  ...dungeonIds.map(dungeonContent),
  openContent('other-dungeon', 'Dungeon', 'dungeon'),
  openContent('guild', 'Guild', 'guild'),
  /* Rift Raid and the Dimension Raid phases: a raid's tick and a raid's leads. */
  openContent('raid', 'Raid', 'raid', 'raid'),
  openContent('unnamed', 'Not yet named', 'unnamed'),
];

export function speedContent(id: SpeedContentId): SpeedContent {
  const content = speedContents.find((entry) => entry.id === id);
  if (!content) throw new Error(`Unknown speed content ${id}.`);
  return content;
}

export function isDungeonId(id: SpeedContentId): id is DungeonId {
  return (dungeonIds as readonly string[]).includes(id);
}

/** The fastest enemy on the floor a dungeon is tuned for, in combat speed. */
export function fastestEnemySpeed(id: DungeonId): number {
  const floor = hardestPveFloor(id);
  const fastest = floor === undefined ? undefined : fastestEnemyOn(floor);
  if (fastest === undefined) throw new Error(`The PvE database's ${id} floor has no stated enemy speed.`);
  return fastest;
}
