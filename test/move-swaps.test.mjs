import assert from 'node:assert/strict';
import test from 'node:test';
import {
  moveShares,
  moveSwapSlots,
  swapKeeper,
  topMoveSwaps,
} from '../src/lib/move-swaps.ts';
import { withRegulationFallback } from '../src/lib/rosters.ts';
import { weightedSets } from '../src/lib/set-stats.ts';

const arcanine = (...moves) => ({
  regulation: 'M-D',
  publishedAt: '2026-01-01',
  reports: [],
  members: [{ pokemon: 'Arcanine', moves }],
});
const teams = [
  arcanine('Heat Wave', 'Extreme Speed', 'Protect', 'Snarl'),
  arcanine('Heat Wave', 'Extreme Speed', 'Protect', 'Will-O-Wisp'),
  arcanine('Flare Blitz', 'Extreme Speed', 'Protect', 'Snarl'),
  {
    regulation: 'M-D',
    publishedAt: '2026-01-01',
    reports: [],
    members: [{ pokemon: 'Incineroar', moves: ['Heat Wave', 'Flare Blitz'] }],
  },
];

test('a swap replaces the move that sets running the new move leave out', () => {
  assert.deepEqual(
    moveSwapSlots(
      'Arcanine',
      ['Extreme Speed', 'Protect', 'Snarl', 'Flare Blitz'],
      ['Heat Wave', 'Roar'],
      teams,
      'M-D'
    ),
    [3, 3]
  );
  assert.deepEqual(
    moveSwapSlots(
      'Arcanine',
      ['Flare Blitz', 'Extreme Speed', 'Protect', 'Snarl'],
      ['Heat Wave'],
      teams,
      'M-D'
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
      teams,
      'M-D'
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
      teams,
      'M-D'
    ),
    [3]
  );
});

test('every slot gets one swap, natural fit first, then the next best', () => {
  assert.deepEqual(
    topMoveSwaps(
      'Arcanine',
      ['Extreme Speed', 'Protect', 'Snarl', 'Flare Blitz'],
      ['Heat Wave', 'Roar', 'Will-O-Wisp', 'Crunch', 'Morning Sun'],
      teams,
      'M-D'
    ),
    ['Roar', 'Will-O-Wisp', 'Crunch', 'Heat Wave']
  );
  assert.deepEqual(
    topMoveSwaps(
      'Arcanine',
      ['Flare Blitz', '', 'Protect', ''],
      ['Heat Wave', 'Snarl', 'Roar'],
      teams,
      'M-D'
    ),
    ['Snarl', 'Heat Wave', 'Roar', '']
  );
});

test('data falls back to earlier regulations, newest first, until there is enough', () => {
  const of = (regulation, count) =>
    Array.from({ length: count }, () => ({ regulation }));
  const entries = [
    ...of('M-A', 2),
    ...of('M-B', 5),
    ...of('M-C', 4),
    ...of('M-D', 3),
    ...of('Unknown', 1),
  ];
  const counts = (current, enough) =>
    Object.fromEntries(
      Object.entries(
        Object.groupBy(
          withRegulationFallback(entries, current, enough),
          ({ entry }) => entry.regulation
        )
      ).map(([regulation, list]) => [regulation, [list.length, list[0].weight]])
    );
  assert.deepEqual(counts('M-D', 3), { 'M-D': [3, 1] });
  assert.deepEqual(counts('M-D', 5), { 'M-D': [3, 1], 'M-C': [4, 0.5] });
  assert.deepEqual(counts('M-C', 10), {
    'M-C': [4, 1],
    'M-B': [5, 6 / 7],
    'M-A': [2, 6 / 7],
  });
  const unknown = withRegulationFallback(entries, 'M-Z');
  assert.equal(unknown.length, 15);
  assert.ok(unknown.every(({ weight }) => weight === 1));
});

test('a move share counts current-regulation sets, adding earlier ones under 5', () => {
  const sets = (regulation, count, move) =>
    Array.from({ length: count }, () => ({
      regulation,
      publishedAt: '2026-01-01',
      reports: [],
      members: [{ pokemon: 'Arcanine', moves: [move] }],
    }));
  const earlier = sets('M-C', 1, 'Roar');
  assert.deepEqual(
    moveShares(
      'Arcanine',
      ['Protect', 'Roar', ''],
      [...sets('M-D', 5, 'Protect'), ...earlier],
      'M-D'
    ),
    [1, 0, 0]
  );
  assert.deepEqual(
    moveShares(
      'Arcanine',
      ['Protect', 'Roar'],
      [...sets('M-D', 4, 'Protect'), ...earlier],
      'M-D'
    ),
    [0.8, 0.2]
  );
  assert.deepEqual(
    moveShares(
      'Arcanine',
      ['Protect', 'Roar'],
      [...sets('M-D', 4, 'Protect'), ...sets('M-C', 4, 'Roar')],
      'M-D'
    ),
    [0.8, 0.2]
  );
  assert.deepEqual(moveShares('Garchomp', ['Earthquake'], earlier, 'M-D'), [0]);
});

test('earlier-regulation sets fill in up to five, each at a reduced weight', () => {
  const sets = (regulation, count) =>
    Array.from({ length: count }, () => ({
      regulation,
      publishedAt: '2026-01-01',
      reports: [],
      members: [{ pokemon: 'Garchomp', moves: ['Earthquake'] }],
    }));
  const weighted = weightedSets(
    'Garchomp',
    [...sets('M-D', 2), ...sets('M-C', 10)],
    'M-D'
  );
  assert.equal(weighted.length, 12);
  const [current, other] = [weighted[0].weight, weighted[1].weight];
  assert.equal(current, other);
  for (const set of weighted.slice(2))
    assert.ok(Math.abs(set.weight - 0.3 * current) < 1e-12);
});

test('after a swap the chip offers the replaced move and the others stay', () => {
  const keep = swapKeeper();
  const first = ['Roar', 'Will-O-Wisp', 'Crunch', 'Heat Wave'];
  assert.deepEqual(
    keep(['Extreme Speed', 'Protect', 'Snarl', 'Flare Blitz'], first, []),
    first
  );
  assert.deepEqual(
    keep(
      ['Extreme Speed', 'Protect', 'Snarl', 'Heat Wave'],
      ['Morning Sun', 'Roar', 'Crunch', 'Flare Blitz'],
      ['Flare Blitz', 'Morning Sun', 'Roar', 'Crunch', 'Will-O-Wisp']
    ),
    ['Roar', 'Will-O-Wisp', 'Crunch', 'Flare Blitz']
  );
  assert.deepEqual(
    keep(
      ['Crunch', 'Protect', 'Snarl', 'Heat Wave'],
      ['Flare Blitz', 'Will-O-Wisp', 'Extreme Speed', 'Flare Blitz'],
      ['Flare Blitz', 'Will-O-Wisp', 'Extreme Speed', 'Morning Sun']
    ),
    ['Extreme Speed', 'Will-O-Wisp', 'Morning Sun', 'Flare Blitz']
  );
});
