import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abilitiesFor,
  championsItemsFor,
  effectText,
  movepoolFor,
} from '../src/lib/movepools.ts';
import { catalogSuggestions } from '../src/lib/workbench.ts';
import { set, team } from './fixtures/swap.mjs';

const salamence = {
  pokemon: 'Salamence',
  item: null,
  ability: null,
  nature: 'Timid',
  spread: '2 HP / 32 SpA / 32 Spe',
  moves: [],
};

test('effectText returns the one-line Champions effect, or empty when unknown', () => {
  assert.equal(
    effectText('move', 'Protect'),
    'Prevents moves from affecting the user this turn.'
  );
  assert.equal(
    effectText('move', 'heat wave'),
    '10% chance to burn the foe(s).'
  );
  assert.equal(
    effectText('move', 'Iron Head'),
    '20% chance to make the target flinch.'
  );
  assert.match(
    effectText('ability', 'Healer'),
    /^50% chance this Pokémon's ally/
  );
  assert.equal(
    effectText('item', 'Life Orb'),
    "Holder's attacks do 1.3× damage, and it loses 1/10 its max HP after the attack."
  );
  assert.equal(effectText('move', 'Banana'), '');
  assert.equal(effectText('item', ''), '');
});

test('movepools cover the roster with Champions moves from every generation', () => {
  assert.ok(movepoolFor('Salamence').includes('Hyper Voice'));
  assert.ok(!movepoolFor('Salamence').includes('Pursuit'));
  assert.deepEqual(movepoolFor('Salamence-Mega'), movepoolFor('salamence'));
  assert.deepEqual(movepoolFor('Pokemon0'), []);
  assert.ok(movepoolFor('Clawitzer').includes('Terrain Pulse'));
  assert.ok(!movepoolFor('Clawitzer').includes('Tera Blast'));
});

test('movepools use Champions learnsets, with forms falling back to their base', () => {
  assert.ok(movepoolFor('Gholdengo').includes('Surf'));
  assert.ok(!movepoolFor('Gholdengo').includes('Thunder Wave'));
  assert.ok(movepoolFor('Incineroar').includes('Fake Out'));
  assert.ok(movepoolFor('Incineroar').includes('Parting Shot'));
  assert.ok(movepoolFor('Kingambit').includes('Sucker Punch'));
  assert.ok(movepoolFor('Rotom-Wash').includes('Hydro Pump'));
  assert.ok(movepoolFor('Rotom-Wash').includes('Volt Switch'));
  assert.ok(movepoolFor('Aegislash-Shield').length > 0);
  assert.ok(movepoolFor('Maushold-Four').length > 0);
});

test('abilitiesFor and championsItemsFor return valid species options', () => {
  assert.deepEqual(abilitiesFor('Incineroar'), ['Blaze', 'Intimidate']);
  assert.deepEqual(abilitiesFor('Mawile'), [
    'Hyper Cutter',
    'Intimidate',
    'Sheer Force',
  ]);
  assert.deepEqual(abilitiesFor('Gengar-Mega'), ['Cursed Body']);
  assert.deepEqual(abilitiesFor('Charizard-Mega-Y'), ['Blaze', 'Solar Power']);
  assert.deepEqual(abilitiesFor('Pokemon0'), []);

  const pikachuItems = championsItemsFor('Pikachu');
  assert.ok(pikachuItems.includes('Light Ball'));
  assert.ok(pikachuItems.includes('Focus Sash'));
  assert.ok(!pikachuItems.includes('Charizardite X'));
  assert.ok(!pikachuItems.includes('Heavy-Duty Boots'));

  const charizardItems = championsItemsFor('Charizard');
  assert.ok(charizardItems.includes('Charizardite X'));
  assert.ok(charizardItems.includes('Charizardite Y'));

  const megaXItems = championsItemsFor('Charizard-Mega-X');
  assert.ok(megaXItems.includes('Charizardite X'));
  assert.ok(!megaXItems.includes('Charizardite Y'));
});

test('M-D additions get their items and moves', () => {
  const heatran = championsItemsFor('Heatran');
  assert.ok(heatran.includes('Heatranite'));
  assert.ok(heatran.includes('Choice Specs'));
  const garchomp = championsItemsFor('Garchomp');
  assert.ok(garchomp.includes('Choice Band'));
  assert.ok(!garchomp.includes('Heatranite'));
  assert.ok(movepoolFor('Heatran').includes('Magma Storm'));
});

test('movepools feed move suggestions without catalog teams', () => {
  const suggestions = catalogSuggestions(salamence, [], 'M-C');
  const moves = suggestions.moves.map((option) => option.value);
  assert.ok(moves.length >= 20);
  assert.ok(moves.includes('Hyper Voice'));
});

test('a Pokémon’s own Mega Stone leads the items no catalog team uses', () => {
  const latios = {
    pokemon: 'Latios',
    item: 'Life Orb',
    ability: 'Levitate',
    nature: null,
    spread: null,
    moves: [],
  };
  const values = (options) => options.map((option) => option.value);
  assert.equal(
    values(catalogSuggestions(latios, [], 'M-D').items)[0],
    'Latiosite'
  );
  assert.deepEqual(
    values(catalogSuggestions(latios, [], 'M-D', [], latios).items).slice(0, 2),
    ['Life Orb', 'Latiosite']
  );
});

test('current-regulation usage leads the items the catalog has no team for', () => {
  const garchomp = set('Garchomp', {
    item: null,
    ability: 'Rough Skin',
    moves: [],
  });
  const usage = [
    { items: { lifeorb: 0.5, garchompitez: 0.4 }, abilities: {}, moves: {} },
  ];
  const items = (rows) =>
    catalogSuggestions(garchomp, [], 'M-D', [], undefined, undefined, [], rows)
      .items.slice(0, 2)
      .map((option) => option.value);
  assert.deepEqual(items(usage), ['Life Orb', 'Garchompite Z']);
  assert.deepEqual(items([]), ['Garchompite', 'Garchompite Z']);
});

test('catalog share and usage share count equally', () => {
  const garchomp = set('Garchomp', {
    item: null,
    ability: 'Rough Skin',
    moves: [],
  });
  const teams = [
    team(
      'a',
      [set('Garchomp', { item: 'Choice Scarf', ability: 'Rough Skin' })],
      { regulation: 'M-D' }
    ),
  ];
  const usage = [
    { items: { choicescarf: 0.4, lifeorb: 0.6 }, abilities: {}, moves: {} },
  ];
  assert.deepEqual(
    catalogSuggestions(
      garchomp,
      teams,
      'M-D',
      [],
      undefined,
      undefined,
      [],
      usage
    )
      .items.slice(0, 2)
      .map((option) => option.value),
    ['Choice Scarf', 'Life Orb']
  );
});
