import assert from 'node:assert/strict';
import test from 'node:test';
import {
  recentFirst,
  recentOpponents,
  rememberOpponent,
} from '../src/lib/recent-opponents.ts';

const memory = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
};

test('recent opponents are newest first, unique and capped per format', () => {
  const storage = memory();
  rememberOpponent(storage, 'doubles', 'Aegislash');
  rememberOpponent(storage, 'doubles', 'Garchomp');
  rememberOpponent(storage, 'doubles', 'Aegislash-Shield');
  assert.deepEqual(recentOpponents(storage, 'doubles'), [
    'Aegislash-Shield',
    'Garchomp',
  ]);
  assert.deepEqual(recentOpponents(storage, 'singles'), []);
  const more = [
    'Rillaboom',
    'Incineroar',
    'Charizard',
    'Dragonite',
    'Gengar',
    'Whimsicott',
    'Basculegion',
  ];
  for (const name of more) rememberOpponent(storage, 'doubles', name);
  assert.deepEqual(recentOpponents(storage, 'doubles'), [
    ...more.reverse(),
    'Aegislash-Shield',
  ]);
});

test('corrupt recents read as none and a failed write keeps the list', () => {
  for (const text of ['{', '{"a":1}', '[1]'])
    assert.deepEqual(recentOpponents({ getItem: () => text }, 'doubles'), []);
  const full = {
    getItem: () => '["Garchomp"]',
    setItem: () => {
      throw new Error('full');
    },
  };
  assert.deepEqual(rememberOpponent(full, 'doubles', 'Gengar'), [
    'Gengar',
    'Garchomp',
  ]);
});

test('recentFirst moves known recents to the front', () => {
  assert.deepEqual(
    recentFirst(
      ['Rillaboom', 'Aegislash', 'Garchomp'],
      ['Garchomp', 'Missingno', 'Aegislash-Shield']
    ),
    ['Garchomp', 'Aegislash', 'Rillaboom']
  );
});
