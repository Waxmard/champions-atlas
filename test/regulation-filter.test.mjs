import assert from 'node:assert/strict';
import test from 'node:test';
import {
  matchesRegulation,
  readRegulations,
  readStoredRegulations,
  regulationChips,
  regulationOptions,
  writeRegulations,
  writeStoredRegulations,
} from '../src/lib/regulation-filter.ts';

test('reads regulations newest first, Unknown last, without repeats or junk', () => {
  const params = new URLSearchParams(
    'reg=M-B&reg=Unknown&reg=M-D&reg=M-B&reg=&reg=a%20b&page=3'
  );
  assert.deepEqual(readRegulations(params), ['M-D', 'M-B', 'Unknown']);
  assert.equal(writeRegulations(params, ['M-D']).toString(), 'reg=M-D');
});

test('no chosen regulation matches every team, and Unknown only when chosen', () => {
  assert.equal(matchesRegulation('Unknown', []), true);
  assert.equal(matchesRegulation('Unknown', ['M-D']), false);
  assert.equal(matchesRegulation('M-D', ['M-C', 'M-D']), true);
  assert.deepEqual(
    regulationOptions(
      [{ regulation: 'M-C' }, { regulation: 'Unknown' }, { regulation: 'M-C' }],
      ['M-A']
    ),
    ['M-C', 'M-A', 'Unknown']
  );
});

test('a chip removes only its own regulation', () => {
  let next;
  const chips = regulationChips(['M-D', 'Unknown'], (value) => (next = value));
  assert.deepEqual(
    chips.map(({ label }) => label),
    ['Regulation M-D', 'Regulation unknown']
  );
  chips[0].onremove();
  assert.deepEqual(next, ['Unknown']);
});

test('the Wishlist choice survives a round trip and unreadable storage reads as none', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  writeStoredRegulations(storage, 'wishlist', ['M-D', 'M-C']);
  assert.deepEqual(
    [...values],
    [['champions-atlas:wishlist-regulations:v1', 'reg=M-D&reg=M-C']]
  );
  assert.deepEqual(readStoredRegulations(storage, 'wishlist'), ['M-D', 'M-C']);
  assert.deepEqual(readStoredRegulations(storage, 'saved'), []);
  assert.deepEqual(
    readStoredRegulations(
      {
        getItem() {
          throw new Error('blocked');
        },
      },
      'wishlist'
    ),
    []
  );
});
