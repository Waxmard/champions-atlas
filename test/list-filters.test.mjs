import assert from 'node:assert/strict';
import test from 'node:test';
import { storedFilters, storeFilters } from '../src/lib/list-filters.ts';

const memory = () => {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
};
const filters = [
  {
    pokemon: 'Incineroar',
    item: 'Sitrus Berry',
    ability: '',
    move: 'Fake Out',
  },
];

test('a list filter comes back for the same list and battle format only', () => {
  const storage = memory();
  storeFilters(storage, 'wishlist', 'doubles', filters);
  assert.deepEqual(storedFilters(storage, 'wishlist', 'doubles'), filters);
  assert.deepEqual(storedFilters(storage, 'wishlist', 'singles'), []);
  assert.deepEqual(storedFilters(storage, 'saved', 'doubles'), []);
  storeFilters(storage, 'wishlist', 'singles', []);
  assert.deepEqual(
    [...storage.values],
    [['champions-atlas:wishlist-filters:v1', 'format=singles']]
  );
});

test('a corrupt or unreadable stored filter reads as none', () => {
  const storage = memory();
  storage.values.set(
    'champions-atlas:wishlist-filters:v1',
    'format=doubles&member=oops'
  );
  assert.deepEqual(storedFilters(storage, 'wishlist', 'doubles'), []);
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(storedFilters(blocked, 'wishlist', 'doubles'), []);
  storeFilters(blocked, 'wishlist', 'doubles', filters);
});
