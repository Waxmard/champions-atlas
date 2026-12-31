import assert from 'node:assert/strict';
import test from 'node:test';
import { battleSpeed, hit, hits, isDamaging } from '../src/lib/battle-calc.ts';
import {
  beforeMega,
  isMega,
  opposingNames,
  conditionOptions,
  inForce,
  likelySet,
  opposingBuilds,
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
const incineroar = () =>
  set('Incineroar', { ability: 'Intimidate', moves: ['Flare Blitz'] });
const damage = (move, min, max, ko) => ({
  move,
  min,
  max,
  ko,
  priority: 0,
  notes: [],
  later: [],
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

test('a Mega can be calculated before it evolves', () => {
  const mega = set('Charizard-Mega-Y', {
    item: 'Charizardite Y',
    ability: 'Blaze',
    spread: '32 SpA',
    moves: ['Heat Wave'],
  });
  const plain = { ...mega, pokemon: 'Charizard', item: null };
  const off = beforeMega(mega);
  assert.equal(isMega(mega), true);
  assert.equal(isMega(off), false);
  const [before] = hits(off, garchomp, 'singles');
  assert.deepEqual([before], hits(plain, garchomp, 'singles'));
  assert.ok(before.max < hits(mega, garchomp, 'singles')[0].max);
  assert.deepEqual(conditionOptions([mega], garchomp).weathers, ['Sun']);
  assert.deepEqual(conditionOptions([off], garchomp).weathers, []);
  assert.equal(off.item, 'Charizardite Y');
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
      damage('Fake Out', 72, 85, 'First turn only'),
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

test('matchupRows deals the weakest move that still OHKOs', () => {
  const attacker = set('Gholdengo', {
    item: 'Choice Specs',
    ability: 'Good as Gold',
    nature: 'Modest',
    spread: '32 SpA',
    moves: ['Steel Beam', 'Flash Cannon'],
  });
  const threat = set('Whimsicott', { ability: 'Prankster' });
  for (const move of attacker.moves)
    assert.ok(hit(attacker, threat, move, 'singles').min >= 100);
  const [row] = matchupRows([attacker], threat, 'singles');
  assert.equal(row.deals.move, 'Flash Cannon');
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

test('the last weather set counts for both sides: a Mega, then the slower', () => {
  const pelipper = set('Pelipper', {
    ability: 'Drizzle',
    moves: ['Weather Ball'],
  });
  const sunny = (pokemon, extra) =>
    set(pokemon, { moves: ['Heat Wave'], ...extra });
  const megaY = sunny('Charizard', { item: 'Charizardite Y' });
  const torkoal = sunny('Torkoal', { ability: 'Drought' });
  const ninetales = sunny('Ninetales', { ability: 'Drought' });
  for (const [own, weather, other] of [
    [megaY, 'Sun', 'Rain'],
    [torkoal, 'Sun', 'Rain'],
    [ninetales, 'Rain', 'Sun'],
  ]) {
    const [row] = matchupRows([own], pelipper, 'doubles');
    assert.equal(row.takes.weather, weather);
    assert.equal(row.deals.weather, weather);
    assert.equal(inForce('weather', weather, [own], pelipper, {}), true);
    assert.equal(inForce('weather', other, [own], pelipper, {}), false);
    assert.equal(toggled('weather', other, [own], pelipper, {}), other);
  }
  const team = [megaY, garchomp];
  assert.equal(inForce('weather', 'Rain', team, pelipper, {}), true);
  assert.equal(inForce('weather', 'Sun', team, pelipper, {}), false);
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

test('an item lists its usage builds, then every other recorded set', () => {
  const orb = (moves) =>
    catalogSet('Garchomp', { item: 'Life Orb', ability: 'Rough Skin', moves });
  const listed = ['Earthquake', 'Poison Jab', 'Swords Dance', 'Protect'];
  const common = ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect'];
  const rare = ['Earthquake', 'Dragon Claw', 'Fire Fang', 'Protect'];
  const teams = [listed.toReversed(), rare, common, common, common].map(
    (moves, index) => team(`t${index}`, [orb(moves)])
  );
  const usage = [
    { share: 0.4, item: 'Life Orb', ability: 'Rough Skin', moves: listed },
  ];
  const holding = (item) =>
    opposingBuilds('Garchomp', teams, 'M-C', item, usage).map(
      ({ evidence, moves }) => [evidence, moves]
    );
  assert.deepEqual(holding('Life Orb'), [
    ['40%', listed],
    ['3 teams', common],
    ['1 team', rare],
  ]);
  assert.deepEqual(holding('Choice Band'), []);
});

const gholdengo = (extra = {}) =>
  set('Gholdengo', {
    ability: 'Good as Gold',
    nature: 'Modest',
    spread: '32 SpA',
    moves: ['Make It Rain'],
    ...extra,
  });

test('a move that lowers its own stat is weaker on the second use', () => {
  const plain = hit(gholdengo(), garchomp, 'Make It Rain', 'doubles');
  assert.deepEqual(
    [plain.ko, plain.later],
    ['98.8% chance to 3HKO', ['-2 SpA after use']]
  );
  const herb = gholdengo({ item: 'White Herb' });
  const restored = hit(herb, garchomp, 'Make It Rain', 'doubles');
  assert.equal(restored.max, plain.max);
  assert.deepEqual(
    [restored.ko, restored.later],
    ['guaranteed 2HKO', ['White Herb']]
  );
});

test('a resist berry and Multiscale soften only the first hit', () => {
  const claw = (defender) =>
    hit(garchomp, set('Dragonite', defender), 'Dragon Claw', 'doubles').ko;
  assert.equal(claw({ ability: 'Multiscale' }), 'guaranteed 2HKO');
  assert.equal(
    claw({ ability: 'Inner Focus', item: 'Haban Berry' }),
    'guaranteed 2HKO'
  );
});

test('Focus Sash stops one hit but not a second one', () => {
  const target = (item) => set('Whimsicott', { ability: 'Prankster', item });
  const rain = hit(
    gholdengo(),
    target('Focus Sash'),
    'Make It Rain',
    'singles'
  );
  assert.equal(rain.ko, 'OHKO without Focus Sash');
  assert.equal(rain.guard, 'Focus Sash');
  const row = { member: garchomp, order: null, takes: rain, deals: rain };
  const [takes, deals] = matchupCells(row);
  assert.equal(takes.tone, 'warning');
  assert.equal(deals.tone, '');
  assert.equal(
    hit(gholdengo(), target(null), 'Make It Rain', 'singles').ko,
    'guaranteed OHKO'
  );
  const twice = set('Aerodactyl', {
    ability: 'Rock Head',
    nature: 'Adamant',
    spread: '32 Atk',
    item: 'Life Orb',
  });
  assert.equal(
    hit(twice, target('Focus Sash'), 'Dual Wingbeat', 'singles').ko,
    'guaranteed OHKO'
  );
});

test('Sitrus Berry and Stamina delay a KO', () => {
  const quake = (pokemon, extra) => {
    const { ko, later } = hit(
      garchomp,
      set(pokemon, extra),
      'Earthquake',
      'doubles'
    );
    return [ko, later];
  };
  const cat = { ability: 'Blaze', spread: '32 HP / 32 Def' };
  assert.deepEqual(quake('Incineroar', cat), ['guaranteed 2HKO', []]);
  assert.deepEqual(quake('Incineroar', { ...cat, item: 'Sitrus Berry' }), [
    '71.5% chance to 2HKO',
    ['Sitrus Berry'],
  ]);
  assert.deepEqual(
    quake('Archaludon', { ability: 'Stamina', spread: '32 HP' }),
    ['90.6% chance to 2HKO', ['Stamina']]
  );
});

test('moves that cannot simply be used twice say so', () => {
  const fakeOut = hit(incineroar(), garchomp, 'Fake Out', 'doubles');
  assert.equal(fakeOut.ko, 'First turn only');
  const sylveon = set('Sylveon', { ability: 'Pixilate' });
  assert.deepEqual(hit(sylveon, rillaboom(), 'Hyper Beam', 'singles').later, [
    'Every other turn',
  ]);
  const solar = (weather) =>
    hit(set('Venusaur'), garchomp, 'Solar Beam', 'singles', { weather }).notes;
  assert.ok(solar(null).includes('Charges first'));
  assert.ok(!solar('Sun').includes('Charges first'));
});

test('a move that needs three hits is a wall only below half damage', () => {
  const outcome = (deals) =>
    matchupCells({ member: garchomp, order: null, deals })[1].outcome;
  assert.equal(
    outcome(damage('Draco Meteor', 62, 73, '4% chance to 3HKO')),
    '4% chance to 3HKO'
  );
  assert.equal(
    outcome(damage('Fake Out', 52, 61, 'First turn only')),
    'First turn only'
  );
  assert.equal(
    outcome(damage('Fake Out', 14, 17, 'First turn only')),
    'Walled'
  );
});

test('Intimidate lowers Attack until it is turned off', () => {
  const notes = (extra, intimidate = true) =>
    hit({ ...garchomp, ...extra }, incineroar(), 'Earthquake', 'doubles', {
      intimidate,
    }).notes;
  assert.deepEqual(notes({}), ['-1 Atk']);
  assert.deepEqual(notes({}, false), []);
  assert.deepEqual(notes({ item: 'White Herb' }), []);
  assert.deepEqual(notes({ ability: 'Defiant' }), ['+1 Atk']);
  assert.deepEqual(notes({ ability: 'Clear Body' }), []);
  const mega = set('Salamence', { item: 'Salamencite', ability: 'Intimidate' });
  assert.equal(conditionOptions([garchomp], mega).intimidate, true);
  assert.equal(conditionOptions([garchomp], rillaboom()).intimidate, false);
  const [on] = matchupRows([garchomp], incineroar(), 'doubles');
  assert.ok(on.deals.notes.includes('-1 Atk'));
});

test('a KO through a Focus Sash beats one the Sash stops', () => {
  const held = {
    ...damage('Make It Rain', 150, 180, 'OHKO without Focus Sash'),
    guard: 'Focus Sash',
  };
  const through = damage('Dual Wingbeat', 160, 190, 'guaranteed OHKO');
  const slow = damage('Shadow Ball', 60, 70, 'guaranteed 2HKO');
  assert.equal(dealtHit([held, through]).move, 'Dual Wingbeat');
  assert.equal(dealtHit([held, slow]).move, 'Make It Rain');
});
