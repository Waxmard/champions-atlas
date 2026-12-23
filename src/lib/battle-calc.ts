import { Generations } from '@smogon/calc/dist/data/index.js';
import type {
  AbilityName,
  ID,
  StatID,
  TypeName,
} from '@smogon/calc/dist/data/interface.js';
import { Field } from '@smogon/calc/dist/field.js';
import { calculateChampions } from '@smogon/calc/dist/mechanics/champions.js';
import { getFinalSpeed } from '@smogon/calc/dist/mechanics/util.js';
import { Move } from '@smogon/calc/dist/move.js';
import { Pokemon } from '@smogon/calc/dist/pokemon.js';
import type { BattleFormat } from './battle-format.ts';
import { championsItem, resolveBattleForm } from './battle-forms.ts';
import { normalize, type Member } from './catalog.ts';
import {
  CHAMPIONS_STATS,
  canonicalNature,
  parseChampionsSpread,
} from './paste.ts';

export type BattleSet = Pick<
  Member,
  'pokemon' | 'item' | 'ability' | 'nature' | 'spread' | 'moves'
>;

export interface Hit {
  move: string;
  min: number;
  max: number;
  ko: string;
  koRolls: number;
  priority: number;
  notes: string[];
  weather?: BattleWeather;
}

export type BattleWeather = 'Sun' | 'Rain' | 'Sand' | 'Snow';

export const ROLLS = 16;
export const NEAR_ALL = 15;

const generation = Generations.get(0);

const terrains: Record<string, 'Grassy' | 'Electric' | 'Psychic' | 'Misty'> = {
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

export function weatherSetBy(set: BattleSet): BattleWeather | undefined {
  const byAbility = weathers[resolveBattleForm(set).ability ?? ''];
  if (byAbility) return byAbility;
  for (const move of set.moves)
    if (weatherMoves[move]) return weatherMoves[move];
}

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

function koRollsOf(
  damage: number | number[] | number[][],
  range: [number, number],
  hp: number
): number {
  if (Array.isArray(damage) && damage.length === ROLLS)
    if (damage.every((roll) => typeof roll === 'number'))
      return (damage as number[]).filter((roll) => roll >= hp).length;
  if (range[0] >= hp) return ROLLS;
  return range[1] < hp ? 0 : ROLLS / 2;
}

function strike(
  attacker: Pokemon,
  defender: Pokemon,
  move: string,
  format: BattleFormat,
  weather?: BattleWeather
): Hit | undefined {
  if (!isDamaging(move)) return undefined;
  const ability = attacker.ability ?? '';
  const other = defender.ability ?? '';
  const counted = weather ?? weathers[ability] ?? weathers[other];
  const field = new Field({
    gameType: format === 'doubles' ? 'Doubles' : 'Singles',
    terrain: terrains[ability] ?? terrains[other],
    weather: counted,
  });
  const calcMove = new Move(generation, move);
  const result = calculateChampions(
    generation,
    attacker.clone(),
    defender.clone(),
    calcMove,
    field.clone()
  );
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
  ].filter((note): note is string => Boolean(note));
  const percent = (damage: number) => Math.floor((damage * 1000) / hp) / 10;
  return {
    move,
    min: percent(range[0]),
    max: percent(range[1]),
    ko: result.kochance().text,
    koRolls: koRollsOf(result.damage, range, hp),
    priority:
      calcMove.priority +
      Number(move === 'Grassy Glide' && field.terrain === 'Grassy'),
    notes,
    weather: desc.weather ? counted : undefined,
  };
}

export function hit(
  attacker: BattleSet,
  defender: BattleSet,
  move: string,
  format: BattleFormat,
  weather?: BattleWeather
): Hit | undefined {
  const from = withOrb(build(attacker));
  const to = build(defender);
  return from && to ? strike(from, to, move, format, weather) : undefined;
}

export function hits(
  attacker: BattleSet,
  defender: BattleSet,
  format: BattleFormat,
  weather?: BattleWeather
): Hit[] {
  const from = withOrb(build(attacker));
  const to = build(defender);
  if (!from || !to) return [];
  return attacker.moves.flatMap(
    (move) => strike(from, to, move, format, weather) ?? []
  );
}

export const strongest = (found: readonly Hit[]): Hit | undefined =>
  found.reduce<Hit | undefined>(
    (best, hit) => (!best || hit.max > best.max ? hit : best),
    undefined
  );

export function strongestHit(
  attacker: BattleSet,
  defender: BattleSet,
  format: BattleFormat,
  weather?: BattleWeather
): Hit | undefined {
  return strongest(hits(attacker, defender, format, weather));
}

export function battleSpeed(
  set: BattleSet,
  conditions: { weather?: BattleWeather } = {}
): number | undefined {
  const pokemon = withOrb(build(set));
  if (!pokemon) return undefined;
  const field = new Field({ weather: conditions.weather });
  return getFinalSpeed(generation, pokemon, field, field.attackerSide);
}
