import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCurrentSet,
  currentSetsKey,
  readCurrentSets,
  updateCurrentSet,
} from '../src/lib/current-sets.ts';
import { commonSet } from '../src/lib/swap-suggestions.ts';
import { set, team } from './fixtures/swap.mjs';

const noLongerRecorded =
  'This in-game set is no longer recorded. Close the editor and try again.';

function memoryStorage(entries) {
  let value = JSON.stringify(entries);
  let writes = 0;
  return {
    get writes() {
      return writes;
    },
    get entries() {
      return JSON.parse(value);
    },
    getItem(key) {
      assert.equal(key, currentSetsKey);
      return value;
    },
    setItem(key, next) {
      assert.equal(key, currentSetsKey);
      writes += 1;
      value = next;
    },
  };
}

const weavileIds = [
  'weavile',
  ...[2, 3, 4, 5, 6].map((copy) => `weavilecopy${copy}`),
];
const recorded = (count) =>
  weavileIds.slice(0, count).map((id) => ({ id, member: set('Weavile') }));

test('addCurrentSet takes the next free copy id', () => {
  const storage = memoryStorage(recorded(1));
  const entry = addCurrentSet(storage, set('Weavile'));
  assert.equal(entry.id, 'weavilecopy2');
  assert.deepEqual(
    storage.entries.map(({ id }) => id),
    ['weavile', 'weavilecopy2']
  );
  assert.equal(readCurrentSets(storage).length, 2);
});

test('addCurrentSet refuses a seventh copy and writes nothing', () => {
  const storage = memoryStorage(recorded(6));
  assert.throws(
    () => addCurrentSet(storage, set('Weavile')),
    new Error('Six copies of this Pokémon are already recorded.')
  );
  assert.equal(storage.writes, 0);
});

test('updateCurrentSet changes only the named copy, even to match a sibling', () => {
  const storage = memoryStorage(recorded(2));
  updateCurrentSet(storage, 'weavilecopy2', set('Weavile', { item: 'New' }));
  assert.deepEqual(
    storage.entries.map(({ member }) => member.item),
    ['Leftovers', 'New']
  );

  updateCurrentSet(storage, 'weavilecopy2', set('Weavile'));
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['weavile', 'Leftovers'],
      ['weavilecopy2', 'Leftovers'],
    ]
  );
});

test('updateCurrentSet rejects unknown ids and other Pokémon without writing', () => {
  const storage = memoryStorage(recorded(2));
  for (const [id, member] of [
    ['weavilecopy3', set('Weavile')],
    ['weavile', set('Ditto')],
  ]) {
    assert.throws(
      () => updateCurrentSet(storage, id, member),
      new Error(noLongerRecorded)
    );
  }
  assert.equal(storage.writes, 0);
});

test('commonSet returns the shared catalog set, or null without one', () => {
  const shared = set('Weavile', {
    item: 'Focus Sash',
    ability: 'Pressure',
    nature: 'Jolly',
    moves: ['Fake Out', 'Icicle Crash', 'Knock Off', 'Protect'],
  });
  const teams = [
    team('a', [set('Mewtwo'), shared]),
    team('b', [shared, set('Kingambit')]),
  ];
  assert.deepEqual(commonSet('Weavile', teams, 'M-C'), shared);
  assert.equal(commonSet('Mew', [team('a', [set('Mewtwo')])], 'M-C'), null);
});
