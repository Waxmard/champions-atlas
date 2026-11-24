import assert from 'node:assert/strict';
import test from 'node:test';
import { moveSwapSlots } from '../src/lib/move-swaps.ts';

const arcanine = (...moves) => ({
  members: [{ pokemon: 'Arcanine', moves }],
});
const teams = [
  arcanine('Heat Wave', 'Extreme Speed', 'Protect', 'Snarl'),
  arcanine('Heat Wave', 'Extreme Speed', 'Protect', 'Will-O-Wisp'),
  arcanine('Flare Blitz', 'Extreme Speed', 'Protect', 'Snarl'),
  { members: [{ pokemon: 'Incineroar', moves: ['Heat Wave', 'Flare Blitz'] }] },
];

test('a swap replaces the move that sets running the new move leave out', () => {
  assert.deepEqual(
    moveSwapSlots(
      'Arcanine',
      ['Extreme Speed', 'Protect', 'Snarl', 'Flare Blitz'],
      ['Heat Wave', 'Roar'],
      teams
    ),
    [3, 3]
  );
  assert.deepEqual(
    moveSwapSlots(
      'Arcanine',
      ['Flare Blitz', 'Extreme Speed', 'Protect', 'Snarl'],
      ['Heat Wave'],
      teams
    ),
    [0]
  );
});

test('a swap fills the first empty slot before replacing a move', () => {
  assert.deepEqual(
    moveSwapSlots(
      'Arcanine',
      ['Flare Blitz', '', 'Protect', ''],
      ['Heat Wave', 'Snarl'],
      teams
    ),
    [1, 1]
  );
});

test('a Pokémon with no catalog sets swaps out its last move', () => {
  assert.deepEqual(
    moveSwapSlots(
      'Garchomp',
      ['Earthquake', 'Protect', 'Rock Slide', 'Dragon Claw'],
      ['Stomping Tantrum'],
      teams
    ),
    [3]
  );
});
