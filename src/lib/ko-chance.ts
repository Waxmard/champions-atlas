import type { Field } from '@smogon/calc/dist/field.js';
import { isGrounded } from '@smogon/calc/dist/mechanics/util.js';
import type { Move } from '@smogon/calc/dist/move.js';
import type { Pokemon } from '@smogon/calc/dist/pokemon.js';
import type { Result } from '@smogon/calc/dist/result.js';

type Boost = [stat: 'atk' | 'def' | 'spa' | 'spd', stages: number];
type Chances = Map<number, number>;

export interface KnockOut {
  ko: string;
  guard?: string;
  later: string[];
}

const MAX_USES = 9;
const statNames = { atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD' };
const selfRaises: Record<string, Boost> = {
  'Electro Shot': ['spa', 1],
  'Meteor Beam': ['spa', 1],
  'Power-Up Punch': ['atk', 1],
  'Torch Song': ['spa', 1],
};
const targetDrops: Record<string, Boost> = {
  'Acid Spray': ['spd', -2],
  'Apple Acid': ['spd', -1],
  'Fire Lash': ['def', -1],
  'Grav Apple': ['def', -1],
  'Lumina Crash': ['spd', -2],
};
const singleUse: Record<string, string> = {
  'Fake Out': 'First turn only',
  'First Impression': 'First turn only',
  Explosion: 'User faints',
  'Final Gambit': 'User faints',
  'Misty Explosion': 'User faints',
  'Self-Destruct': 'User faints',
};
const restsAfter = new Set([
  'Blast Burn',
  'Blood Moon',
  'Frenzy Plant',
  'Giga Impact',
  'Gigaton Hammer',
  'Hydro Cannon',
  'Hyper Beam',
  'Meteor Assault',
  'Rock Wrecker',
]);
const chargeSkippedIn: Record<string, 'Sun' | 'Rain' | null> = {
  'Electro Shot': 'Rain',
  'Meteor Beam': null,
  'Solar Beam': 'Sun',
  'Solar Blade': 'Sun',
};
const trapping = new Set([
  'Bind',
  'Fire Spin',
  'Infestation',
  'Magma Storm',
  'Sand Tomb',
  'Thunder Cage',
  'Whirlpool',
  'Wrap',
]);
const powerFromHp = new Set(['Crush Grip', 'Hard Press']);

export function chargesFirst(
  attacker: Pokemon,
  move: string,
  field: Field
): boolean {
  const skip = chargeSkippedIn[move];
  if (skip === undefined || attacker.hasAbility('Mega Sol')) return false;
  return skip === null || !field.hasWeather(skip);
}

function endOfTurn(
  defender: Pokemon,
  field: Field,
  move: string
): { change: number; causes: string[] } {
  const full = defender.maxHP();
  const heals = move !== 'Psychic Noise';
  const hurts = !defender.hasAbility('Magic Guard');
  const effects: [applies: boolean, share: number, cause: string][] = [
    [
      field.hasWeather('Sun') && defender.hasAbility('Dry Skin', 'Solar Power'),
      -8,
      `${defender.ability} damage`,
    ],
    [
      heals && field.hasWeather('Rain') && defender.hasAbility('Dry Skin'),
      8,
      'Dry Skin recovery',
    ],
    [
      heals &&
        ((field.hasWeather('Rain') && defender.hasAbility('Rain Dish')) ||
          (field.hasWeather('Snow') && defender.hasAbility('Ice Body'))),
      16,
      `${defender.ability} recovery`,
    ],
    [
      hurts &&
        field.hasWeather('Sand') &&
        !defender.hasType('Rock', 'Ground', 'Steel') &&
        !defender.hasAbility(
          'Overcoat',
          'Sand Force',
          'Sand Rush',
          'Sand Veil'
        ) &&
        !defender.hasItem('Safety Goggles'),
      -16,
      'sandstorm damage',
    ],
    [heals && defender.hasItem('Leftovers'), 16, 'Leftovers recovery'],
    [
      heals && field.hasTerrain('Grassy') && isGrounded(defender, field),
      16,
      'Grassy Terrain recovery',
    ],
    [hurts && trapping.has(move), -8, 'trapping damage'],
  ];
  const active = effects.filter(([applies]) => applies);
  return {
    change: active.reduce(
      (sum, [, share]) =>
        sum + Math.sign(share) * Math.floor(full / Math.abs(share)),
      0
    ),
    causes: active.map(([, , cause]) => cause),
  };
}

function rollsOf(damage: Result['damage']): number[][] {
  if (typeof damage === 'number') return [[damage]];
  const flat = damage.filter((roll) => typeof roll === 'number');
  if (!flat.length) return damage as number[][];
  return flat.length === 16 ? [flat] : flat.map((roll) => [roll]);
}

function shift(pokemon: Pokemon, [stat, stages]: Boost): string {
  const change = pokemon.hasAbility('Contrary') ? -stages : stages;
  pokemon.boosts[stat] = Math.max(
    -6,
    Math.min(6, pokemon.boosts[stat] + change)
  );
  return `${change > 0 ? '+' : ''}${change} ${statNames[stat]} after use`;
}

const total = (states: Chances) =>
  [...states.values()].reduce((sum, chance) => sum + chance, 0);

const add = (states: Chances, key: number, chance: number) =>
  states.set(key, (states.get(key) ?? 0) + chance);

function koText(alive: number, uses: number, causes: string[] = []): string {
  const percent =
    Math.max(Math.min(Math.round((1 - alive) * 1000), 999), 1) / 10;
  const odds = alive === 0 ? 'guaranteed' : `${percent}% chance to`;
  const after = causes.length ? ` after ${causes.join(' and ')}` : '';
  return `${odds} ${uses === 1 ? 'O' : uses}HKO${after}`;
}

function guardOf(defender: Pokemon): string | undefined {
  if (defender.hasItem('Focus Sash')) return 'Focus Sash';
  if (defender.hasAbility('Sturdy')) return 'Sturdy';
  return defender.hasAbility('Disguise') && defender.named('Mimikyu')
    ? 'Disguise'
    : undefined;
}

export function knockOut(
  attacker: Pokemon,
  defender: Pokemon,
  move: Move,
  first: Result,
  calculate: (attacker: Pokemon, defender: Pokemon) => Result
): KnockOut {
  const { name, category, dropsStats = 0 } = move;
  const from = attacker.clone();
  const to = defender.clone();
  const target = first.defender;
  const full = to.maxHP();
  const guard = guardOf(target);
  const berry =
    target.hasItem('Sitrus Berry') &&
    name !== 'Knock Off' &&
    !from.hasAbility('Unnerve');
  const later = new Set<string>();
  const done = (ko: string, held?: string): KnockOut => ({
    ko,
    guard: held,
    later: [...later],
  });
  let ate = false;

  const land = (states: Chances, use: number, held?: string): Chances => {
    const cache = new Map<number, number[][]>();
    const rollsAt = (hp: number) => {
      const key = powerFromHp.has(name) ? hp : Number(hp === full);
      const known = cache.get(key);
      if (known) return known;
      to.originalCurHP = hp;
      const rolls = rollsOf((use === 1 ? first : calculate(from, to)).damage);
      cache.set(key, rolls);
      return rolls;
    };
    const landed: Chances = new Map();
    for (const [start, chance] of states) {
      let current: Chances = new Map([[start, chance]]);
      rollsAt(Math.abs(start)).forEach((rolls, index) => {
        const next: Chances = new Map();
        const busts = held === 'Disguise' && use === 1 && index === 0;
        for (const [key, share] of current)
          for (const roll of rolls) {
            const hp = Math.abs(key);
            let left = hp - (busts ? Math.floor(full / 8) : roll);
            if (left <= 0 && held && hp === full) left = 1;
            if (left <= 0) continue;
            const eats = berry && key > 0 && left <= full / 2;
            if (eats) {
              left += Math.floor(full / 4);
              ate = true;
            }
            add(next, eats || key < 0 ? -left : left, share / rolls.length);
          }
        current = next;
      });
      for (const [key, share] of current) add(landed, key, share);
    }
    return landed;
  };
  const endTurn = (states: Chances, change: number): Chances => {
    if (!change) return states;
    const next: Chances = new Map();
    for (const [key, chance] of states) {
      const hp = Math.min(full, Math.abs(key) + change);
      if (hp > 0) add(next, key < 0 ? -hp : hp, chance);
    }
    return next;
  };

  const start: Chances = new Map([[full, 1]]);
  let states = land(start, 1, guard);
  if (total(states) < 1) return done(koText(total(states), 1));
  if (guard) {
    const alive = total(land(start, 1));
    if (alive < 1)
      return done(
        `${koText(alive, 1).replace('guaranteed ', '')} without ${guard}`,
        guard
      );
  }
  const hitCount = rollsOf(first.damage).length;
  if (name === 'Knock Off' || first.rawDesc.defenderItem?.endsWith(' Berry'))
    to.item = undefined;
  const { change, causes } = endOfTurn(to, first.field, name);
  const rests = restsAfter.has(name);
  const idles = rests || chargesFirst(from, name, first.field);
  const ownBoost: Boost | undefined = dropsStats
    ? [category === 'Special' ? 'spa' : 'atk', -dropsStats]
    : selfRaises[name];
  const resists = target.hasAbility('Clear Body', 'Shield Dust', 'White Smoke');
  const targetDrop = resists ? undefined : targetDrops[name];

  for (let use = 1; use <= MAX_USES; use++) {
    if (use > 1) states = land(states, use, guard);
    states = endTurn(states, change);
    if (ate) later.add('Sitrus Berry');
    const alive = total(states);
    if (alive < 1 - 1e-9) return done(koText(alive, use, causes));
    if (singleUse[name]) return done(singleUse[name]);
    if (rests) later.add('Every other turn');
    if (idles) states = endTurn(states, change);
    if (ownBoost) {
      const note = shift(from, ownBoost);
      if (from.boosts[ownBoost[0]] < 0 && from.hasItem('White Herb')) {
        from.boosts[ownBoost[0]] = 0;
        from.item = undefined;
        later.add('White Herb');
      } else if (!target.hasAbility('Unaware')) later.add(note);
    }
    if (targetDrop) later.add(shift(to, targetDrop));
    if (target.hasAbility('Stamina')) {
      shift(to, ['def', hitCount]);
      if (category === 'Physical') later.add('Stamina');
    }
    if (target.hasAbility('Weak Armor') && category === 'Physical') {
      shift(to, ['def', -hitCount]);
      later.add('Weak Armor');
    }
  }
  return done('');
}
