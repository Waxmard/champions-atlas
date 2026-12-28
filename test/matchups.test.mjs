import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEAR_ALL,
  battleSpeed,
  hit,
  hits,
  isDamaging,
  strongestHit,
} from '../src/lib/battle-calc.ts';
import {
  benchmarks,
  opposingNames,
  conditionOptions,
  likelySet,
  opposingItems,
  toggled,
  matchupCells,
  matchupRows,
  setMatchups,
  speedLabel,
  threatSets,
  dealtHit,
} from '../src/lib/matchups.ts';
import { isCompleteSpread, parseChampionsSpread } from '../src/lib/paste.ts';
import { SPREAD, set as catalogSet, team } from './fixtures/swap.mjs';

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
const damage = (move, min, max, ko, koRolls = 0) => ({
  move,
  min,
  max,
  ko,
  koRolls,
  priority: 0,
  notes: [],
});

test('Regulation M-D Pokémon and moves calculate', () => {
  const heatran = set('Heatran', {
    ability: 'Flash Fire',
    spread: '32 SpA',
    moves: ['Magma Storm'],
  });
  assert.ok(hit(heatran, rillaboom(), 'Magma Storm', 'doubles'));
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

  assert.deepEqual(benchmarks(mine, threats, 'doubles'), [
    { label: 'Outspeeds', pokemon: 'Rillaboom' },
    { label: 'Survives', pokemon: 'Garchomp' },
    { label: 'OHKOs', pokemon: 'Incineroar' },
    { label: 'Outsped by', pokemon: 'Garchomp' },
    { label: "KO'd by", pokemon: 'Rillaboom' },
    { label: '2HKOs', pokemon: 'Garchomp' },
  ]);
});

test('a 15 of 16 survival is labelled and a 14 of 16 is not listed', () => {
  const bulkFor = (points) =>
    benchmarks(
      { ...incineroar(`${points} HP`), moves: [] },
      [garchomp],
      'doubles'
    ).find((cell) => cell.label === 'Survives');
  const rollsAt = (points) =>
    strongestHit(garchomp, incineroar(`${points} HP`), 'doubles').koRolls;
  const points = Array.from({ length: 33 }, (_, index) => index);
  const edge = points.find((point) => rollsAt(point) === 1);
  const short = points.find((point) => rollsAt(point) === 2);
  assert.notEqual(edge, undefined);
  assert.notEqual(short, undefined);
  assert.equal(bulkFor(edge).pokemon, 'Garchomp');
  assert.equal(bulkFor(short).pokemon, undefined);
});

test('matchupRows order and damage lines', () => {
  const [row] = matchupRows([garchomp], incineroar(), 'doubles');
  assert.equal(row.order, 'faster');
  assert.equal(row.takes.move, 'Flare Blitz');
  assert.equal(row.deals.move, 'Earthquake');
  const [none] = matchupRows(
    [garchomp],
    { ...incineroar(), moves: ['Protect'] },
    'doubles'
  );
  assert.equal(none.takes, undefined);
  const [every] = matchupRows(
    [{ ...garchomp, moves: ['Protect', 'Dragon Claw', 'Earthquake'] }],
    { ...incineroar(), moves: ['Fake Out', 'Protect', 'Flare Blitz'] },
    'doubles'
  );
  assert.deepEqual(
    every.taken.map(({ move }) => move),
    ['Fake Out', 'Flare Blitz']
  );
  assert.deepEqual(
    every.dealt.map(({ move }) => move),
    ['Dragon Claw', 'Earthquake']
  );
});

test('dealtHit shows the weakest OHKO and the strongest slower KO', () => {
  const pick = (all) => dealtHit(all)?.move;
  assert.equal(
    pick([
      damage('Steel Beam', 110, 130, 'guaranteed OHKO'),
      damage('Make It Rain', 100, 118, 'guaranteed OHKO'),
      damage('Shadow Ball', 60, 70, 'guaranteed 2HKO'),
    ]),
    'Make It Rain'
  );
  assert.equal(
    pick([
      damage('Steel Beam', 110, 130, 'guaranteed OHKO'),
      damage('Make It Rain', 85, 101, '6.3% chance to OHKO'),
    ]),
    'Make It Rain'
  );
  assert.equal(
    pick([
      damage('Fake Out', 50, 60, 'guaranteed 2HKO'),
      damage('Flare Blitz', 70, 80, 'guaranteed 2HKO'),
    ]),
    'Flare Blitz'
  );
  assert.equal(
    pick([
      damage('Fake Out', 100, 120, 'guaranteed OHKO'),
      damage('Flare Blitz', 130, 150, 'guaranteed OHKO'),
    ]),
    'Fake Out'
  );
  assert.equal(
    pick([
      damage('Shadow Ball', 60, 70, 'guaranteed 2HKO'),
      damage('Make It Rain', 80, 95, 'guaranteed 2HKO'),
    ]),
    'Make It Rain'
  );
  assert.equal(
    pick([
      damage('Flash Cannon', 55, 65, 'guaranteed 2HKO'),
      damage('Shadow Ball', 60, 70, 'guaranteed 3HKO'),
    ]),
    'Flash Cannon'
  );
  assert.equal(pick([damage('A', 5, 6, ''), damage('B', 8, 9, '')]), 'B');
  assert.equal(dealtHit([]), undefined);
});

test('benchmarks name the weakest move that still OHKOs', () => {
  const attacker = set('Gholdengo', {
    item: 'Choice Specs',
    ability: 'Good as Gold',
    nature: 'Modest',
    spread: '32 SpA',
    moves: ['Steel Beam', 'Flash Cannon'],
  });
  const threat = set('Whimsicott', { ability: 'Prankster' });
  for (const move of attacker.moves)
    assert.ok(hit(attacker, threat, move, 'singles').koRolls >= NEAR_ALL);
  const power = benchmarks(attacker, [threat], 'singles').find(
    (cell) => cell.label === 'OHKOs'
  );
  assert.equal(power.pokemon, 'Whimsicott');
  const [row] = matchupRows([attacker], threat, 'singles');
  assert.equal(row.deals.move, 'Flash Cannon');
  assert.deepEqual(row.takes, strongestHit(threat, attacker, 'singles'));
});

test('a 2HKO names the strongest move', () => {
  const gholdengo = (moves) =>
    set('Gholdengo', {
      ability: 'Good as Gold',
      nature: 'Modest',
      spread: '32 SpA',
      moves,
    });
  const [row] = matchupRows(
    [gholdengo(['Flash Cannon', 'Steel Beam'])],
    set('Garchomp'),
    'singles'
  );
  assert.equal(row.deals.move, 'Steel Beam');
  const attacker = gholdengo(['Flash Cannon', 'Make It Rain']);
  const threat = set('Rillaboom');
  assert.ok(
    hits(attacker, threat, 'singles').every(
      (hit) => hit.min >= 50 && hit.koRolls < NEAR_ALL
    )
  );
  const power = benchmarks(attacker, [threat], 'singles').find(
    (cell) => cell.label === '2HKOs'
  );
  assert.equal(power.pokemon, 'Rillaboom');
});

test('matchupCells label speed by move order and damage by result', () => {
  const row = { member: garchomp, speed: 100, opposing: 90, order: 'faster' };
  const speed = (extra, trickRoom = false) =>
    speedLabel({ ...row, ...extra }, trickRoom);
  assert.equal(speed({}), 'Faster');
  assert.equal(speed({ order: null }), 'Speed');
  assert.equal(matchupCells(row).length, 2);
  assert.equal(speed({ speed: 200 }), '2× faster');
  assert.equal(speed({ speed: 180 }), 'Faster');
  assert.equal(speed({ speed: 40, order: 'slower' }), '2× slower');
  assert.equal(speed({ speed: 80, order: 'slower' }), 'Slower');
  assert.equal(speed({ order: 'slower' }, true), 'Moves second');
  const bulk = (takes) => matchupCells({ ...row, takes })[0];
  const power = (deals) => matchupCells({ ...row, deals })[1];
  assert.deepEqual(bulk(damage('Flare Blitz', 110, 130, 'guaranteed OHKO')), {
    kind: 'bulk',
    label: 'Takes',
    outcome: 'Guaranteed OHKO',
    move: 'Flare Blitz',
    damage: '110–130%',
    tags: [],
    tone: 'error',
  });
  const chance = bulk(damage('Flare Blitz', 90, 105, '31.3% chance to OHKO'));
  assert.equal(chance.outcome, '31.3% chance to OHKO');
  assert.equal(chance.tone, 'warning');
  const twoHko = bulk(damage('Flare Blitz', 45, 55, '81.3% chance to 2HKO'));
  assert.equal(twoHko.outcome, '81.3% chance to 2HKO');
  assert.equal(twoHko.tone, '');
  const walls = bulk(damage('Flare Blitz', 16.4, 19.6, 'possible 5HKO'));
  assert.equal(walls.outcome, 'Walls');
  assert.equal(walls.move, 'Flare Blitz');
  assert.equal(walls.damage, '16.4–19.6%');
  assert.equal(walls.tone, 'success');
  const walled = power(damage('Earthquake', 10, 12, ''));
  assert.equal(walled.outcome, 'Walled');
  assert.equal(walled.move, 'Earthquake');
  assert.equal(walled.damage, '10–12%');
  assert.equal(walled.tone, '');
  assert.equal(
    power(damage('Earthquake', 100, 118, 'guaranteed OHKO')).tone,
    'success'
  );
  assert.deepEqual(bulk(undefined), {
    kind: 'bulk',
    label: 'Takes',
    outcome: 'No damage',
    tags: [],
    tone: 'success',
  });
  assert.deepEqual(power(undefined), {
    kind: 'power',
    label: 'Deals',
    outcome: 'No damaging move',
    tags: [],
    tone: '',
  });
  const fakeOut = {
    ...hit(incineroar(), rillaboom(), 'Fake Out', 'doubles'),
    ko: 'guaranteed 2HKO',
  };
  assert.ok(bulk(fakeOut).tags.includes('Priority'));
});

test('damage cells show an ability stat boost', () => {
  const tatsugiri = set('Tatsugiri', {
    item: 'Tatsugirinite',
    ability: 'Commander',
    nature: 'Modest',
    moves: ['Draco Meteor'],
  });
  const defender = { ...incineroar(), ability: 'Blaze' };
  const deals = hit(tatsugiri, defender, 'Draco Meteor', 'doubles');
  assert.deepEqual(deals.notes, ['+1 SpA']);
  const bare = { ...tatsugiri, item: null };
  assert.deepEqual(hit(bare, defender, 'Draco Meteor', 'doubles').notes, []);
  const cell = matchupCells({ member: tatsugiri, deals, order: null })[1];
  assert.deepEqual(cell.tags, ['+1 SpA']);
  assert.equal(cell.outcome, '93.8% chance to OHKO');
});

test('hits list the items, abilities and terrain they count', () => {
  const target = set('Basculegion', { ability: 'Swift Swim' });
  const notes = (attacker, defender, move) =>
    hit(attacker, defender, move, 'doubles').notes;
  assert.deepEqual(
    notes(rillaboom({ item: 'Choice Band' }), target, 'Wood Hammer'),
    ['Choice Band']
  );
  assert.deepEqual(notes(rillaboom(), target, 'Wood Hammer'), []);
  assert.deepEqual(
    notes(rillaboom({ ability: 'Grassy Surge' }), target, 'Wood Hammer'),
    ['Grassy Terrain']
  );
  assert.deepEqual(
    notes(
      { ...garchomp, moves: ['Dragon Claw'] },
      set('Dragonite', { ability: 'Multiscale' }),
      'Dragon Claw'
    ),
    ['Multiscale']
  );
  const charizard = set('Charizard', {
    ability: 'Blaze',
    moves: ['Heat Wave'],
  });
  const vest = rillaboom({ item: 'Assault Vest' });
  const takes = hit(charizard, vest, 'Heat Wave', 'doubles');
  assert.deepEqual(takes.notes, ['Assault Vest']);
  assert.ok(
    matchupCells({ member: vest, takes, order: null })[0].tags.includes(
      'Assault Vest'
    )
  );
});

test('hits carry the weather they count', () => {
  const charizard = set('Charizard', {
    ability: 'Blaze',
    spread: '32 SpA',
    moves: ['Heat Wave'],
  });
  assert.equal(
    hit(charizard, garchomp, 'Heat Wave', 'singles').weather,
    undefined
  );
  assert.equal(
    hit(charizard, garchomp, 'Heat Wave', 'singles', { weather: 'Sun' })
      .weather,
    'Sun'
  );
  const megaY = { ...charizard, item: 'Charizardite Y' };
  const deals = hit(megaY, garchomp, 'Heat Wave', 'singles');
  assert.equal(deals.weather, 'Sun');
  assert.ok(
    matchupCells({ member: megaY, deals, order: null })[1].tags.includes('Sun')
  );
  assert.equal(
    hit(megaY, garchomp, 'Dragon Pulse', 'singles').weather,
    undefined
  );
});

test('an attacker with Toxic Boost counts its Toxic Orb', () => {
  const zangoose = (ability) =>
    set('Zangoose', {
      item: 'Toxic Orb',
      ability,
      nature: 'Jolly',
      spread: '32 Atk',
      moves: ['Facade'],
    });
  const boosted = hit(zangoose('Toxic Boost'), garchomp, 'Facade', 'singles');
  const plain = hit(zangoose('Immunity'), garchomp, 'Facade', 'singles');
  assert.ok(boosted.max > plain.max * 3);
  assert.ok(boosted.notes.includes('Toxic Boost'));
  const taken = hit(garchomp, zangoose('Toxic Boost'), 'Earthquake', 'singles');
  assert.ok(!taken.ko.includes('toxic damage'));
});

test('an orb leaves an immune type without a status', () => {
  const speed = (pokemon, item) =>
    battleSpeed(set(pokemon, { item, ability: 'Quick Feet' }));
  assert.ok(speed('Garchomp', 'Toxic Orb') > speed('Garchomp', null));
  assert.equal(speed('Gengar', 'Toxic Orb'), speed('Gengar', null));
  assert.equal(speed('Charizard', 'Flame Orb'), speed('Charizard', null));
});

test('setMatchups lists every other threat in order', () => {
  const list = setMatchups(
    garchomp,
    [incineroar(), rillaboom(), garchomp],
    'doubles'
  );
  assert.deepEqual(
    list.map(({ pokemon }) => pokemon),
    ['Incineroar', 'Rillaboom']
  );
  assert.equal(list[0].row.deals.move, 'Earthquake');
});

test('likelySet borrows a recorded spread, else infers one', () => {
  const common = catalogSet('Garchomp', {
    item: 'Choice Scarf',
    ability: 'Rough Skin',
    nature: 'Jolly',
    spread: null,
    moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect'],
  });
  const recorded = catalogSet('Garchomp', {
    item: 'Life Orb',
    ability: 'Rough Skin',
    nature: 'Adamant',
    moves: ['Earthquake', 'Stomping Tantrum', 'Rock Slide', 'Protect'],
  });
  const borrowed = likelySet(
    'Garchomp',
    [team('a', [common]), team('b', [common]), team('c', [recorded])],
    'M-C'
  );
  assert.equal(borrowed.spreadNote, 'most used spread');
  assert.equal(borrowed.member.item, 'Choice Scarf');
  assert.equal(borrowed.member.spread, SPREAD);
  assert.equal(borrowed.member.nature, 'Adamant');
  const inferred = likelySet('Garchomp', [team('a', [common])], 'M-C');
  assert.equal(inferred.spreadNote, 'inferred spread');
  assert.ok(isCompleteSpread(parseChampionsSpread(inferred.member.spread)));
});

test('speed abilities in weather double Speed', () => {
  const venusaur = set('Venusaur', {
    ability: 'Chlorophyll',
    spread: '32 Spe',
  });
  assert.equal(
    battleSpeed(venusaur, { weather: 'Sun' }),
    battleSpeed(venusaur) * 2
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
  const off = { trickRoom: false, weather: null };
  const [normal] = matchupRows([garchomp], incineroar(), 'doubles', off);
  const [room] = matchupRows([garchomp], incineroar(), 'doubles', {
    ...off,
    trickRoom: true,
  });
  assert.equal(normal.order, 'faster');
  assert.equal(room.order, 'slower');
  assert.equal(room.speed, normal.speed);
});

test('conditionOptions lists the weathers someone can set', () => {
  const options = conditionOptions(
    [set('Charizard', { item: 'Charizardite Y', moves: ['Heat Wave'] })],
    incineroar()
  );
  assert.equal(options.trickRoom, false);
  assert.deepEqual(options.weathers, ['Sun']);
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

test('opposing Pokémon rank by weighted share, earlier sets legal now included', () => {
  const regulationTeam = (id, regulation, pokemon) => ({
    id,
    regulation,
    publishedAt: '2026-01-01',
    reports: [],
    members: [set(pokemon)],
  });
  const teams = [
    ...[1, 2, 3, 4, 5, 6].map((index) =>
      regulationTeam(`r${index}`, 'M-D', 'Rillaboom')
    ),
    regulationTeam('g', 'M-D', 'Garchomp'),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((index) =>
      regulationTeam(`i${index}`, 'M-C', 'Incineroar')
    ),
  ];
  const names = opposingNames(teams, 'M-D');
  assert.equal(names[0], 'Rillaboom');
  assert.ok(names.includes('Incineroar'));
});

test('likelySet takes a Pikalytics build and a catalog spread', () => {
  const recorded = catalogSet('Rillaboom', {
    item: 'Miracle Seed',
    ability: 'Grassy Surge',
    moves: ['Grassy Glide', 'Fake Out', 'Wood Hammer', 'U-turn'],
  });
  const moves = ['Grassy Glide', 'Fake Out', 'Wood Hammer', 'High Horsepower'];
  const likely = likelySet(
    'Rillaboom',
    [team('a', [recorded], { regulation: 'M-D' })],
    'M-D',
    { share: 0.553, item: 'Assault Vest', ability: 'Grassy Surge', moves }
  );
  assert.equal(likely.member.item, 'Assault Vest');
  assert.deepEqual(likely.member.moves, moves);
  assert.equal(likely.member.spread, SPREAD);
  assert.equal(likely.spreadNote, 'most used spread');
});

test('a Pokémon without a recorded set uses the ladder', () => {
  const teams = [team('a', [catalogSet('Garchomp')], { regulation: 'M-D' })];
  const spread = '32 HP / 2 Def / 32 SpA';
  const ladder = {
    regulation: 'M-C',
    partners: {},
    spreads: { rotomwash: { Modest: { [spread]: 0.4 } } },
    usage: {
      rotomwash: {
        items: { sitrusberry: 0.2, leftovers: 0.6 },
        abilities: { levitate: 1 },
        moves: {
          protect: 0.3,
          hydropump: 0.9,
          thunderbolt: 0.7,
          voltswitch: 0.8,
          willowisp: 0.6,
        },
      },
      incineroar: { items: {}, abilities: {}, moves: {} },
    },
  };
  assert.deepEqual(opposingNames(teams, 'M-D', ladder), [
    'Garchomp',
    'Rotom-Wash',
  ]);
  assert.deepEqual(opposingNames(teams, 'M-D'), ['Garchomp']);
  const likely = likelySet('Rotom-Wash', teams, 'M-D', undefined, ladder);
  assert.equal(likely.fromLadder, true);
  assert.equal(likely.spreadNote, 'most used spread');
  assert.deepEqual(likely.member.moves, [
    'Hydro Pump',
    'Volt Switch',
    'Thunderbolt',
    'Will-O-Wisp',
  ]);
  assert.equal(likely.member.item, 'Leftovers');
  assert.equal(likely.member.nature, 'Modest');
  assert.equal(likely.member.spread, spread);
  assert.equal(likelySet('Rotom-Wash', teams, 'M-D'), null);
  assert.equal(
    likelySet('Garchomp', teams, 'M-D', undefined, ladder).fromLadder,
    false
  );
});

test('terrain and weather can be turned off', () => {
  const surge = rillaboom({ ability: 'Grassy Surge' });
  const off = { terrain: 'None' };
  const on = hit(surge, garchomp, 'Wood Hammer', 'doubles');
  const without = hit(surge, garchomp, 'Wood Hammer', 'doubles', off);
  assert.ok(on.notes.includes('Grassy Terrain'));
  assert.ok(!without.notes.includes('Grassy Terrain'));
  assert.ok(without.max < on.max);
  assert.equal(
    hit(surge, garchomp, 'Grassy Glide', 'doubles', off).priority,
    0
  );
  const megaY = set('Charizard', {
    item: 'Charizardite Y',
    moves: ['Heat Wave'],
  });
  assert.equal(
    hit(megaY, garchomp, 'Heat Wave', 'singles', { weather: 'None' }).weather,
    undefined
  );
});

test('row Speed follows the weather in force', () => {
  const venusaur = set('Venusaur', { ability: 'Chlorophyll' });
  const megaY = set('Charizard', { item: 'Charizardite Y' });
  const opposing = (conditions) =>
    matchupRows([megaY], venusaur, 'doubles', conditions)[0].opposing;
  assert.equal(opposing(), battleSpeed(venusaur) * 2);
  assert.equal(
    opposing({ trickRoom: false, weather: 'None' }),
    battleSpeed(venusaur)
  );
});

test('a condition toggles off when an ability sets it', () => {
  const surge = rillaboom({ ability: 'Grassy Surge' });
  const press = (kind, value, members, opponent) => (current) =>
    toggled(kind, value, members, opponent, { [kind]: current });
  const grassy = press('terrain', 'Grassy', [garchomp], surge);
  assert.equal(grassy(null), 'None');
  assert.equal(grassy('None'), 'Grassy');
  assert.equal(grassy('Grassy'), 'None');
  const megaY = set('Charizard', { item: 'Charizardite Y' });
  const sun = press('weather', 'Sun', [megaY, garchomp], incineroar());
  assert.equal(sun(null), 'Sun');
  assert.equal(sun('Sun'), null);
});

test('conditionOptions lists terrain from an ability or a move', () => {
  const terrains = (opponent) =>
    conditionOptions([garchomp], opponent).terrains;
  assert.deepEqual(terrains(rillaboom({ ability: 'Grassy Surge' })), [
    'Grassy',
  ]);
  assert.deepEqual(terrains(rillaboom({ moves: ['Grassy Terrain'] })), [
    'Grassy',
  ]);
  assert.deepEqual(terrains(rillaboom()), []);
});

test('each opposing item brings its own recorded set', () => {
  const scarf = catalogSet('Garchomp', {
    item: 'Choice Scarf',
    ability: 'Rough Skin',
    moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Stomping Tantrum'],
  });
  const orb = catalogSet('Garchomp', {
    item: 'Life Orb',
    ability: 'Rough Skin',
    moves: ['Earthquake', 'Poison Jab', 'Swords Dance', 'Protect'],
  });
  const teams = [
    team('a', [scarf]),
    team('b', [scarf]),
    team('c', [scarf]),
    team('d', [orb]),
  ];
  const holding = (item) =>
    likelySet('Garchomp', teams, 'M-C', undefined, undefined, item).member;
  assert.deepEqual(holding('Life Orb').moves, orb.moves);
  assert.deepEqual(holding('Choice Scarf').moves, scarf.moves);
  assert.deepEqual(holding('Choice Band').moves, scarf.moves);
  assert.equal(holding('Choice Band').item, 'Choice Band');
  const build = { share: 0.4, item: 'Assault Vest', ability: '', moves: [] };
  const items = (first, builds) =>
    opposingItems('Garchomp', teams, 'M-C', first, builds);
  assert.deepEqual(items(null, []), ['Choice Scarf', 'Life Orb']);
  assert.deepEqual(items('Life Orb', [build, build]), [
    'Life Orb',
    'Assault Vest',
    'Choice Scarf',
  ]);
});
