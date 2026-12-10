import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEAR_ALL,
  ROLLS,
  battleSpeed,
  hit,
  hits,
  isDamaging,
  strongestHit,
} from '../src/lib/battle-calc.ts';
import {
  benchmarks,
  conditionOptions,
  likelySet,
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
      hit: hits(mine, threat, 'doubles')
        .filter((hit) => hit.koRolls >= NEAR_ALL)
        .sort((a, b) => a.min - b.min)[0],
    }))
    .filter(({ hit }) => hit)
    .sort((a, b) => a.hit.min - b.hit.min);

  const [speedCell, bulk, power] = benchmarks(mine, threats, 'doubles');
  assert.equal(speedCell.label, 'Outspeeds');
  assert.equal(speedCell.pokemon, slower[0].pokemon);
  assert.equal(bulk.label, 'Survives');
  assert.equal(bulk.pokemon, taken[0].threat.pokemon);
  assert.equal(bulk.lines[0], taken[0].hit.move);
  assert.equal(power.label, 'OHKOs');
  assert.equal(power.pokemon, dealt[0].threat.pokemon);
  assert.equal(power.lines[0], dealt[0].hit.move);
  assert.equal(benchmarks(mine, threats, 'doubles').length, 3);
});

test('a 15 of 16 survival is labelled and a 14 of 16 is not listed', () => {
  const bulkFor = (points) =>
    benchmarks(
      { ...incineroar(`${points} HP`), moves: [] },
      [garchomp],
      'doubles'
    ).find((cell) => cell.kind === 'bulk');
  const rollsAt = (points) =>
    strongestHit(garchomp, incineroar(`${points} HP`), 'doubles').koRolls;
  const points = Array.from({ length: 33 }, (_, index) => index);
  const edge = points.find((point) => rollsAt(point) === 1);
  const short = points.find((point) => rollsAt(point) === 2);
  assert.notEqual(edge, undefined);
  assert.notEqual(short, undefined);
  assert.equal(bulkFor(edge).pokemon, 'Garchomp');
  assert.equal(bulkFor(edge).lines[0], 'Earthquake');
  assert.ok(bulkFor(edge).lines[1].endsWith(' · 15/16'));
  assert.deepEqual(bulkFor(short).lines, ['—']);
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
    (cell) => cell.kind === 'power'
  );
  assert.equal(power.lines[0], 'Flash Cannon');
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
    (cell) => cell.kind === 'power'
  );
  assert.equal(power.label, '2HKOs');
  assert.equal(power.lines[0], 'Make It Rain');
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
    hit(charizard, garchomp, 'Heat Wave', 'singles', 'Sun').weather,
    'Sun'
  );
  const megaY = { ...charizard, item: 'Charizardite Y' };
  const deals = hit(megaY, garchomp, 'Heat Wave', 'singles');
  assert.equal(deals.weather, 'Sun');
  assert.ok(
    matchupCells({ member: megaY, deals, order: null })[1].tags.includes('Sun')
  );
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
