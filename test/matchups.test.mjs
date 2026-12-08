import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEAR_ALL,
  ROLLS,
  battleSpeed,
  hit,
  isDamaging,
  strongestHit,
} from '../src/lib/battle-calc.ts';
import {
  benchmarks,
  conditionOptions,
  matchupRows,
  threatSets,
} from '../src/lib/matchups.ts';

const set = (pokemon, extra = {}) => ({
  pokemon,
  item: null,
  ability: null,
  nature: 'Hardy',
  spread: null,
  moves: [],
  ...extra,
});
const rillaboom = (extra = {}) =>
  set('Rillaboom', {
    ability: 'Overgrow',
    nature: 'Adamant',
    spread: '32 Atk',
    moves: ['Wood Hammer', 'Grassy Glide'],
    ...extra,
  });
const garchomp = set('Garchomp', {
  ability: 'Rough Skin',
  nature: 'Adamant',
  spread: '32 Atk / 32 Spe',
  moves: ['Earthquake'],
});
const incineroar = (spread = null) =>
  set('Incineroar', { ability: 'Intimidate', spread, moves: ['Flare Blitz'] });

test('Choice Band raises damage', () => {
  const target = set('Basculegion', { ability: 'Swift Swim' });
  const banded = hit(
    rillaboom({ item: 'Choice Band' }),
    target,
    'Wood Hammer',
    'doubles'
  );
  const bare = hit(rillaboom(), target, 'Wood Hammer', 'doubles');
  assert.ok(banded.max > bare.max);
});

test('Regulation M-D Pokémon and moves calculate', () => {
  const heatran = set('Heatran', {
    ability: 'Flash Fire',
    spread: '32 SpA',
    moves: ['Magma Storm'],
  });
  assert.ok(hit(heatran, rillaboom(), 'Magma Storm', 'doubles'));
});

test('terrain from the attacker ability raises damage', () => {
  const target = set('Basculegion', { ability: 'Swift Swim' });
  const surge = hit(
    rillaboom({ ability: 'Grassy Surge' }),
    target,
    'Grassy Glide',
    'doubles'
  );
  const plain = hit(rillaboom(), target, 'Grassy Glide', 'doubles');
  assert.ok(surge.max > plain.max);
});

test('spread moves lose power in doubles', () => {
  const charizard = set('Charizard', {
    spread: '32 SpA',
    moves: ['Heat Wave'],
  });
  const doubles = hit(charizard, rillaboom(), 'Heat Wave', 'doubles');
  const singles = hit(charizard, rillaboom(), 'Heat Wave', 'singles');
  assert.ok(doubles.max < singles.max);
});

test('a Mega Stone calculates as the Mega', () => {
  const base = set('Charizard', { spread: '32 SpA', moves: ['Heat Wave'] });
  const mega = { ...base, item: 'Charizardite Y' };
  assert.ok(
    hit(mega, rillaboom(), 'Heat Wave', 'singles').max >
      hit(base, rillaboom(), 'Heat Wave', 'singles').max
  );
});

test('status moves and immunities are not hits', () => {
  assert.equal(isDamaging('Protect'), false);
  assert.equal(isDamaging('Tailwind'), false);
  assert.equal(isDamaging('Low Kick'), true);
  assert.equal(hit(rillaboom(), incineroar(), 'Protect', 'doubles'), undefined);
  assert.equal(
    hit(garchomp, set('Charizard'), 'Earthquake', 'doubles'),
    undefined
  );
});

test('battleSpeed uses nature and Speed points', () => {
  assert.equal(
    battleSpeed(
      set('Basculegion', { nature: 'Jolly', spread: '2 HP / 32 Atk / 32 Spe' })
    ),
    143
  );
  assert.equal(battleSpeed(set('Missingno')), undefined);
});

test('benchmarks name one threat per kind and skip the own species', () => {
  const mine = set('Basculegion', {
    ability: 'Swift Swim',
    nature: 'Jolly',
    spread: '32 HP / 32 Atk / 32 Spe',
    moves: ['Wave Crash', 'Last Respects'],
  });
  const threats = [
    rillaboom(),
    garchomp,
    incineroar('32 HP'),
    set('Basculegion', { moves: ['Wave Crash'], spread: '32 Atk' }),
  ];
  const others = threats.slice(0, 3);
  const speed = battleSpeed(mine);
  const slower = others
    .filter((threat) => battleSpeed(threat) < speed)
    .sort((a, b) => battleSpeed(b) - battleSpeed(a));
  const taken = others
    .map((threat) => ({
      threat,
      hit: strongestHit(threat, mine, 'doubles'),
    }))
    .filter(({ hit }) => hit && hit.koRolls <= ROLLS - NEAR_ALL)
    .sort((a, b) => b.hit.max - a.hit.max);
  const dealt = others
    .map((threat) => ({
      threat,
      hit: strongestHit(mine, threat, 'doubles'),
    }))
    .filter(({ hit }) => hit && hit.koRolls >= NEAR_ALL)
    .sort((a, b) => a.hit.min - b.hit.min);

  const result = benchmarks(mine, threats, 'doubles');
  assert.equal(
    result.find((row) => row.kind === 'speed')?.text,
    `Outspeeds ${slower[0].pokemon}`
  );
  assert.ok(
    result
      .find((row) => row.kind === 'bulk')
      .text.startsWith(
        `Survives ${taken[0].threat.pokemon}'s ${taken[0].hit.move}`
      )
  );
  assert.ok(
    result
      .find((row) => row.kind === 'power')
      .text.startsWith(
        `OHKOs ${dealt[0].threat.pokemon} with ${dealt[0].hit.move}`
      )
  );
  assert.equal(result.length, 3);
  assert.ok(result.every((row) => !row.text.includes('Basculegion')));
});

test('a 15 of 16 survival is labelled and a 14 of 16 is not listed', () => {
  const bulkFor = (points) =>
    benchmarks(
      { ...incineroar(`${points} HP`), moves: [] },
      [garchomp],
      'doubles'
    ).find((row) => row.kind === 'bulk')?.text;
  const rollsAt = (points) =>
    strongestHit(garchomp, incineroar(`${points} HP`), 'doubles').koRolls;
  const points = Array.from({ length: 33 }, (_, index) => index);
  const edge = points.find((point) => rollsAt(point) === 1);
  const short = points.find((point) => rollsAt(point) === 2);
  assert.notEqual(edge, undefined);
  assert.notEqual(short, undefined);
  assert.equal(bulkFor(edge), "Survives Garchomp's Earthquake (15/16)");
  assert.equal(bulkFor(short), undefined);
});

test('matchupRows order and damage lines', () => {
  const [row] = matchupRows([garchomp], incineroar(), null, 'doubles');
  assert.equal(row.order, 'faster');
  assert.equal(row.takes.move, 'Flare Blitz');
  assert.equal(row.deals.move, 'Earthquake');
  const [named] = matchupRows(
    [garchomp],
    incineroar(),
    'Flare Blitz',
    'doubles'
  );
  assert.equal(named.takes.move, 'Flare Blitz');
  const [none] = matchupRows(
    [garchomp],
    { ...incineroar(), moves: ['Protect'] },
    'Protect',
    'doubles'
  );
  assert.equal(none.takes, undefined);
});

test('Tailwind and speed abilities in weather double Speed', () => {
  const plain = battleSpeed(garchomp);
  assert.equal(battleSpeed(garchomp, { tailwind: true }), plain * 2);
  const venusaur = set('Venusaur', {
    ability: 'Chlorophyll',
    spread: '32 Spe',
  });
  assert.equal(
    battleSpeed(venusaur, { weather: 'Sun' }),
    battleSpeed(venusaur) * 2
  );
});

test('chosen weather changes damage', () => {
  const charizard = set('Charizard', {
    ability: 'Blaze',
    spread: '32 SpA',
    moves: ['Heat Wave'],
  });
  assert.ok(
    hit(charizard, garchomp, 'Heat Wave', 'singles', 'Sun').max >
      hit(charizard, garchomp, 'Heat Wave', 'singles').max
  );
});

test('hits carry move priority, Grassy Glide only in Grassy Terrain', () => {
  const surge = rillaboom({ ability: 'Grassy Surge' });
  assert.equal(hit(surge, garchomp, 'Grassy Glide', 'doubles').priority, 1);
  assert.equal(hit(surge, garchomp, 'Wood Hammer', 'doubles').priority, 0);
  assert.equal(
    hit(rillaboom(), garchomp, 'Grassy Glide', 'doubles').priority,
    0
  );
  assert.equal(
    hit(incineroar(), rillaboom(), 'Fake Out', 'doubles').priority,
    3
  );
});

test('Trick Room flips who moves first', () => {
  const off = {
    tailwind: false,
    theirTailwind: false,
    trickRoom: false,
    weather: null,
  };
  const [normal] = matchupRows([garchomp], incineroar(), null, 'doubles', off);
  const [room] = matchupRows([garchomp], incineroar(), null, 'doubles', {
    ...off,
    trickRoom: true,
  });
  assert.equal(normal.order, 'faster');
  assert.equal(room.order, 'slower');
  assert.equal(room.speed, normal.speed);
});

test('conditionOptions names the Tailwind and weather setters', () => {
  const options = conditionOptions(
    [
      set('Whimsicott', { ability: 'Prankster', moves: ['Tailwind'] }),
      set('Charizard', { item: 'Charizardite Y', moves: ['Heat Wave'] }),
    ],
    incineroar()
  );
  assert.equal(options.tailwind, 'Whimsicott');
  assert.equal(options.theirTailwind, false);
  assert.equal(options.trickRoom, false);
  assert.deepEqual(options.weathers, [
    { weather: 'Sun', by: 'Charizard-Mega-Y' },
  ]);
});

test('threatSets lists the most used Pokémon first and caches', () => {
  const team = (id, pokemon) => ({
    id,
    regulation: 'M-D',
    publishedAt: '2026-01-01',
    reports: [],
    members: pokemon.map((name) =>
      set(name, { ability: 'Pressure', moves: ['Protect', 'Tackle'] })
    ),
  });
  const teams = [
    team('a', ['Garchomp', 'Rillaboom', 'Incineroar']),
    team('b', ['Garchomp', 'Rillaboom', 'Incineroar']),
    team('c', ['Garchomp', 'Rillaboom']),
    team('d', ['Garchomp']),
  ];
  const sets = threatSets(teams, 'M-D');
  assert.deepEqual(
    sets.map(({ pokemon }) => pokemon),
    ['Garchomp', 'Rillaboom', 'Incineroar']
  );
  assert.equal(threatSets(teams, 'M-D'), sets);
});
