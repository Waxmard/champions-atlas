import { Generations } from '@smogon/calc/dist/data/index.js';
import type {
  AbilityName,
  ID,
  StatID,
  TypeName,
} from '@smogon/calc/dist/data/interface.js';
import { Field } from '@smogon/calc/dist/field.js';
import { calculateChampions } from '@smogon/calc/dist/mechanics/champions.js';
import {
  checkIntimidate,
  getFinalSpeed,
} from '@smogon/calc/dist/mechanics/util.js';
import { Move } from '@smogon/calc/dist/move.js';
import { Pokemon } from '@smogon/calc/dist/pokemon.js';
import type { BattleFormat } from './battle-format.ts';
import { championsItem, resolveBattleForm } from './battle-forms.ts';
import { normalize, type Member } from './catalog.ts';
import { chargesFirst, knockOut, type KnockOut } from './ko-chance.ts';
import {
  CHAMPIONS_STATS,
  canonicalNature,
  parseChampionsSpread,
} from './paste.ts';

type BattleSet = Pick<
  Member,
  'pokemon' | 'item' | 'ability' | 'nature' | 'spread' | 'moves'
>;

export interface Hit extends KnockOut {
  move: string;
  min: number;
  max: number;
  priority: number;
  notes: string[];
  weather?: BattleWeather;
}

export type BattleWeather = 'Sun' | 'Rain' | 'Sand' | 'Snow';
export type BattleTerrain = 'Grassy' | 'Electric' | 'Psychic' | 'Misty';

export interface BattleField {
  weather?: BattleWeather | 'None' | null;
  terrain?: BattleTerrain | 'None' | null;
}

export interface HitConditions extends BattleField {
  intimidate?: boolean;
}

interface SetField {
  weather?: BattleWeather;
  terrain?: BattleTerrain;
}

const generation = Generations.get(0);

const terrains: Record<string, BattleTerrain> = {
  'Grassy Surge': 'Grassy',
  'Electric Surge': 'Electric',
  'Psychic Surge': 'Psychic',
  'Misty Surge': 'Misty',
};
const weathers: Record<string, BattleWeather> = {
  Drizzle: 'Rain',
  Drought: 'Sun',
  'Sand Stream': 'Sand',
  'Snow Warning': 'Snow',
};
const weatherMoves: Record<string, BattleWeather> = {
  'Sunny Day': 'Sun',
  'Rain Dance': 'Rain',
  Sandstorm: 'Sand',
  Snowscape: 'Snow',
};

const terrainMoves: Record<string, BattleTerrain> = {
  'Grassy Terrain': 'Grassy',
  'Electric Terrain': 'Electric',
  'Psychic Terrain': 'Psychic',
  'Misty Terrain': 'Misty',
};

export function autoField(set: BattleSet): SetField {
  const ability = resolveBattleForm(set).ability ?? '';
  return { weather: weathers[ability], terrain: terrains[ability] };
}

export function fieldSetBy(set: BattleSet): SetField {
  const { weather, terrain } = autoField(set);
  const setter = (table: Record<string, unknown>) =>
    set.moves.find((move) => table[move]) ?? '';
  return {
    weather: weather ?? weatherMoves[setter(weatherMoves)],
    terrain: terrain ?? terrainMoves[setter(terrainMoves)],
  };
}

const active = <T extends string>(
  chosen: T | 'None' | null | undefined,
  ...automatic: (T | undefined)[]
): T | undefined =>
  chosen === 'None'
    ? undefined
    : (chosen ?? automatic.find((value) => value !== undefined));

export function isDamaging(move: string): boolean {
  const category = generation.moves.get(normalize(move) as ID)?.category;
  return category !== undefined && category !== 'Status';
}

function build(set: BattleSet): Pokemon | undefined {
  const form = resolveBattleForm(set);
  if (form.error) return undefined;
  const points = parseChampionsSpread(set.spread);
  const evs = Object.fromEntries(
    CHAMPIONS_STATS.map((stat) => [
      stat.toLowerCase() as StatID,
      points?.[stat] ?? 0,
    ])
  );
  return new Pokemon(generation, form.pokemon, {
    ability: (form.ability ?? undefined) as AbilityName | undefined,
    nature: canonicalNature(set.nature) ?? undefined,
    item: championsItem(normalize(set.item ?? ''))?.name,
    evs,
  });
}

const orbs: Record<string, { status: 'tox' | 'brn'; immune: TypeName[] }> = {
  'Toxic Orb': { status: 'tox', immune: ['Poison', 'Steel'] },
  'Flame Orb': { status: 'brn', immune: ['Fire'] },
};
const statusAbilities: Record<string, true> = {
  'Toxic Boost': true,
  Guts: true,
  'Quick Feet': true,
};

function withOrb(pokemon: Pokemon | undefined): Pokemon | undefined {
  const orb = orbs[pokemon?.item ?? ''];
  if (
    pokemon &&
    orb &&
    statusAbilities[pokemon.ability ?? ''] &&
    !pokemon.hasType(...orb.immune)
  )
    pokemon.status = orb.status;
  return pokemon;
}

function strike(
  attacker: Pokemon,
  defender: Pokemon,
  move: string,
  format: BattleFormat,
  field: BattleField = {}
): Hit | undefined {
  if (!isDamaging(move)) return undefined;
  const ability = attacker.ability ?? '';
  const other = defender.ability ?? '';
  const weather = active(field.weather, weathers[ability], weathers[other]);
  const terrain = active(field.terrain, terrains[ability], terrains[other]);
  const conditions = new Field({
    gameType: format === 'doubles' ? 'Doubles' : 'Singles',
    terrain,
    weather,
  });
  const calcMove = new Move(generation, move);
  const calculate = (from: Pokemon, to: Pokemon) =>
    calculateChampions(
      generation,
      from.clone(),
      to.clone(),
      calcMove.clone(),
      conditions.clone()
    );
  const result = calculate(attacker, defender);
  const range = result.range();
  if (range[1] <= 0) return undefined;
  const hp = defender.maxHP();
  const desc = result.rawDesc;
  const stage = desc.attackBoost;
  const notes = [
    stage
      ? `${stage > 0 ? '+' : ''}${stage} ${desc.attackEVs?.split(' ').pop()}`
      : undefined,
    desc.attackerItem,
    desc.attackerAbility,
    desc.defenderItem,
    desc.defenderAbility,
    desc.terrain && `${desc.terrain} Terrain`,
    chargesFirst(attacker, move, result.field) && 'Charges first',
  ].filter((note): note is string => Boolean(note));
  const percent = (damage: number) => Math.floor((damage * 1000) / hp) / 10;
  return {
    move,
    min: percent(range[0]),
    max: percent(range[1]),
    ...knockOut(attacker, defender, calcMove, result, calculate),
    priority:
      calcMove.priority +
      Number(move === 'Grassy Glide' && terrain === 'Grassy'),
    notes,
    weather: desc.weather ? weather : undefined,
  };
}

const intimidator = new Pokemon(generation, 'Incineroar', {
  ability: 'Intimidate' as AbilityName,
  abilityOn: true,
});

export const intimidates = (set: BattleSet): boolean =>
  set.ability === 'Intimidate' ||
  resolveBattleForm(set).ability === 'Intimidate';

function pairUp(
  attacker: BattleSet,
  defender: BattleSet,
  { intimidate }: HitConditions
): [Pokemon, Pokemon] | undefined {
  const from = withOrb(build(attacker));
  const to = build(defender);
  if (!from || !to) return undefined;
  if (intimidate && intimidates(defender)) {
    checkIntimidate(generation, intimidator, from);
    if (from.boosts.atk < 0 && from.hasItem('White Herb')) {
      from.boosts.atk = 0;
      from.item = undefined;
    }
  }
  return [from, to];
}

export function hit(
  attacker: BattleSet,
  defender: BattleSet,
  move: string,
  format: BattleFormat,
  field: HitConditions = {}
): Hit | undefined {
  const pair = pairUp(attacker, defender, field);
  return pair && strike(...pair, move, format, field);
}

export function hits(
  attacker: BattleSet,
  defender: BattleSet,
  format: BattleFormat,
  field: HitConditions = {}
): Hit[] {
  const pair = pairUp(attacker, defender, field);
  if (!pair) return [];
  return attacker.moves.flatMap(
    (move) => strike(...pair, move, format, field) ?? []
  );
}

export const strongest = (found: readonly Hit[]): Hit | undefined =>
  found.reduce<Hit | undefined>(
    (best, hit) => (!best || hit.max > best.max ? hit : best),
    undefined
  );

export function battleSpeed(
  set: BattleSet,
  conditions: BattleField = {}
): number | undefined {
  const pokemon = withOrb(build(set));
  if (!pokemon) return undefined;
  const field = new Field({
    weather: active(conditions.weather),
    terrain: active(conditions.terrain),
  });
  return getFinalSpeed(generation, pokemon, field, field.attackerSide);
}
