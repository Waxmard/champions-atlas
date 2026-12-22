import assert from 'node:assert/strict';
import test from 'node:test';
import { digestTeam, digestTeams } from '../src/lib/team-digest.ts';
import {
  idsToFetch,
  mergeSavedTeams,
  planTeamWrites,
  sameTeamDigests,
  TEAM_WRITE_LIMIT,
  validateTeamIds,
} from '../src/lib/team-sync.ts';
import { orderedWishlist } from '../src/lib/team-collections.ts';
import { MAX_SAVED_TEAMS, parseSavedTeams } from '../src/lib/workbench.ts';

const promote = (entry) => {
  const rest = { ...entry };
  delete rest.collection;
  return rest;
};

const team = (id, name = id) => ({
  id,
  name,
  original: {
    id,
    name: id,
    regulation: 'M-C',
    pasteUrl: '',
    paste: null,
    members: Array.from({ length: 6 }, (_, i) => ({
      pokemon: `Pokemon${i}`,
      item: 'Item',
      ability: null,
      moves: ['Protect'],
      nature: null,
      spread: null,
      set: `Pokemon${i} @ Item\n- Protect`,
    })),
  },
  members: Array.from({ length: 6 }, (_, i) => ({
    pokemon: `Pokemon${i}`,
    item: 'Item',
    ability: null,
    moves: ['Protect'],
    nature: null,
    spread: null,
    set: `Pokemon${i} @ Item\n- Protect`,
  })),
  changeSlot: null,
  sources: [],
});
const merge = async (base, local, remote, ids = new Map(), sent = new Set()) =>
  mergeSavedTeams(
    base === null ? null : await digestTeams(base),
    local,
    remote.map((entry) => ({ id: entry.id, team: entry })),
    ids,
    sent
  );
const sameTeams = async (a, b) =>
  sameTeamDigests(await digestTeams(a), await digestTeams(b));

test('sequential saves share one original ID and stale devices accept edits and deletion', async () => {
  const t0 = [team('one')];
  const t1 = [team('one', 'Desktop')];
  const t2 = [team('one', 'Mobile latest')];
  assert.deepEqual(await merge(t0, t1, t0), t1);
  assert.deepEqual(await merge(t0, t0, t1), t1);
  assert.deepEqual(await merge(t1, t2, t1), t2);
  assert.deepEqual(await merge(t1, t1, t2), t2);
  assert.deepEqual(await merge(t1, t1, []), []);
  assert.deepEqual(await merge(t1, [], t1), []);
});

test('independent team changes compose in cloud order', async () => {
  const base = [team('one'), team('two')];
  assert.deepEqual(
    await merge(
      base,
      [team('one', 'local'), base[1]],
      [base[0], team('two', 'remote')]
    ),
    [team('one', 'local'), team('two', 'remote')]
  );
});

test('conflicting edits retain displaced exact member and raw set in one recovered team', async () => {
  const base = [team('one')];
  const local = [team('one', 'Local')];
  const remote = [team('one', 'Remote')];
  remote[0].members[0].item = 'Life Orb';
  remote[0].members[0].set = 'Exact raw text\nIVs: 0 Atk';
  const ids = new Map();
  const result = await merge(base, local, remote, ids);
  assert.equal(result.length, 2);
  assert.equal(result[0].name, 'Local');
  assert.equal(result[1].name, 'Remote (recovered)');
  assert.equal(result[1].members[0].set, 'Exact raw text\nIVs: 0 Atk');
  assert.equal(result[1].members[0].item, 'Life Orb');
  assert.deepEqual(await merge(base, local, remote, ids), result);
  assert.deepEqual(await merge(result, result, result), result);
});

test('an unconfirmed save from this phone is never recovered as a copy', async () => {
  const base = [team('one')];
  const uploaded = [{ ...team('one'), record: { wins: 1, losses: 0 } }];
  const newer = [{ ...team('one'), record: { wins: 2, losses: 0 } }];
  const sent = new Set([(await digestTeam(uploaded[0])).full]);
  for (const [known, local, expected] of [
    [base, newer, newer],
    [base, base, base],
    [base, [], []],
    [null, newer, newer],
    [null, [], uploaded],
  ])
    assert.deepEqual(
      await merge(known, local, uploaded, new Map(), sent),
      expected
    );

  const other = [team('one', 'Other device')];
  const conflicted = await merge(base, newer, other, new Map(), sent);
  assert.equal(conflicted.length, 2);
  assert.deepEqual(conflicted[0], newer[0]);
  assert.equal(conflicted[1].name, 'Other device (recovered)');
});

test('deletion versus edit respects absence and keeps displaced edits', async () => {
  const base = [team('one')];
  const remote = [team('one', 'Remote edit')];
  const deleted = await merge(base, [], remote);
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].name, 'Remote edit (recovered)');
  assert.notEqual(deleted[0].id, 'one');
  assert.deepEqual(await merge(base, [team('one', 'Local edit')], []), [
    team('one', 'Local edit'),
  ]);
  assert.deepEqual(await merge(base, [], base), []);
});

test('first adoption unions unique IDs and recovers local collision, not matching map reorder', async () => {
  const cloud = team('one', 'Cloud');
  const local = team('one', 'Local');
  const merged = await merge(
    null,
    [local, team('local')],
    [cloud, team('cloud')]
  );
  assert.deepEqual(
    merged.map(({ name }) => name),
    ['Cloud', 'cloud', 'local', 'Local (recovered)']
  );
  const reordered = structuredClone(cloud);
  reordered.members[0] = Object.fromEntries(
    Object.entries(reordered.members[0]).reverse()
  );
  assert.equal(
    (await digestTeam(cloud)).full,
    (await digestTeam(reordered)).full
  );
  assert.deepEqual(await merge(null, [reordered], [cloud]), [reordered]);
  assert.equal(
    await sameTeams([cloud, team('two')], [team('two'), cloud]),
    true
  );
});

test('a save during an in-flight commit remains pending after rebase', async () => {
  const base = [team('one')];
  const captured = [team('one', 'First')];
  const committed = await merge(base, captured, base);
  for (const newer of [
    [team('one', 'Second')],
    [captured[0], team('two')],
    [],
  ]) {
    const rebased = await merge(captured, newer, committed);
    assert.equal(await sameTeams(rebased, newer), true);
    assert.equal(await sameTeams(rebased, committed), false);
  }
});

test('overflow throws without mutating inputs', async () => {
  const base = Array.from({ length: MAX_SAVED_TEAMS }, (_, i) =>
    team(String(i))
  );
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local[0].name = 'Local';
  remote[0].name = 'Remote';
  await assert.rejects(merge(base, local, remote), /Sync needs more room/);
  assert.equal(base[0].name, '0');
  assert.equal(local[0].name, 'Local');
  assert.equal(remote[0].name, 'Remote');
});

test('team IDs are limited to the saved team maximum', () => {
  const ids = (count) => Array.from({ length: count }, (_, i) => `team${i}`);
  assert.equal(validateTeamIds(ids(MAX_SAVED_TEAMS)).length, MAX_SAVED_TEAMS);
  assert.throws(
    () => validateTeamIds(ids(MAX_SAVED_TEAMS + 1)),
    /Cloud saved teams could not be read/
  );
  assert.throws(() => validateTeamIds(['a', 'a']));
  assert.throws(() => validateTeamIds(['a/b']));
});

const wishlisted = (id, name = id) => ({
  ...team(id, name),
  collection: 'wishlist',
  sources: [
    { name: 'Source', pasteUrl: 'https://pokepast.es/abcdef1234567890' },
  ],
});

test('promotion versus stale Wishlist deletion recovers the promoted team intact', async () => {
  const base = [wishlisted('wish')];
  const promoted = [promote(base[0])];
  const ids = new Map();
  const recovered = await merge(base, [], promoted, ids);
  assert.equal(recovered.length, 1);
  assert.notEqual(recovered[0].id, 'wish');
  assert.equal(recovered[0].name, 'wish (recovered)');
  assert.equal(recovered[0].collection, undefined);
  assert.deepEqual(recovered[0].original, promoted[0].original);
  assert.deepEqual(recovered[0].members, promoted[0].members);
  assert.deepEqual(recovered[0].sources, promoted[0].sources);
  assert.deepEqual(await merge(base, [], promoted, ids), recovered);
  assert.deepEqual(await merge(recovered, recovered, recovered), recovered);
  assert.deepEqual(await merge(base, promoted, []), promoted);
});

test('recovered conflicting teams keep each side collection', async () => {
  const base = [wishlisted('wish')];
  const localEdit = [{ ...base[0], name: 'Local rename' }];
  const remotePromoted = [promote(base[0])];
  const result = await merge(base, localEdit, remotePromoted);
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map(({ id, name, collection }) => ({ id, name, collection })),
    [
      { id: 'wish', name: 'Local rename', collection: 'wishlist' },
      {
        id: result[1].id,
        name: 'wish (recovered)',
        collection: undefined,
      },
    ]
  );
  assert.notEqual(result[1].id, 'wish');
  assert.deepEqual(result[1].sources, base[0].sources);
});

test('first adoption recovery retains Wishlist collection on the displaced team', async () => {
  const cloud = promote(wishlisted('one', 'Cloud'));
  const local = wishlisted('one', 'Local');
  const merged = await merge(null, [local], [cloud]);
  assert.deepEqual(
    merged.map(({ name, collection }) => ({ name, collection })),
    [
      { name: 'Cloud', collection: undefined },
      { name: 'Local (recovered)', collection: 'wishlist' },
    ]
  );
});

const ranked = (id, wishlistOrder, name = id) => ({
  ...wishlisted(id, name),
  wishlistOrder,
});

test('one-sided Wishlist reorders sync in either direction and survive rebase', async () => {
  const base = [ranked('a', 0), ranked('b', 1), ranked('c', 2)];
  const reordered = [ranked('a', 1), ranked('b', 0), ranked('c', 2)];
  assert.deepEqual(await merge(base, reordered, base), reordered);
  assert.deepEqual(await merge(base, base, reordered), reordered);
  assert.equal(await sameTeams(base, reordered), false);
  assert.equal(await sameTeams(reordered, [...reordered].reverse()), true);

  const remote = [ranked('a', 0), ranked('b', 2), ranked('c', 1)];
  const committed = await merge(base, reordered, remote);
  assert.deepEqual(committed, [ranked('a', 1), ranked('b', 0), ranked('c', 1)]);
  const newer = [ranked('a', 2), ranked('b', 0), ranked('c', 2)];
  const rebased = await merge(reordered, newer, committed);
  assert.deepEqual(rebased, [ranked('a', 2), ranked('b', 0), ranked('c', 1)]);
  assert.equal(await sameTeams(rebased, committed), false);
});

test('Wishlist reorders combine with opposite-side edits without recovery', async () => {
  const base = [ranked('wish', 0)];
  const reordered = [ranked('wish', 2)];
  const renamed = { ...base[0], name: 'Renamed' };
  const edited = structuredClone(base[0]);
  edited.members[0].item = 'Life Orb';
  edited.members[0].set = 'Exact edited set\nIVs: 0 Atk';
  for (const edit of [renamed, edited]) {
    const expected = [{ ...edit, wishlistOrder: 2 }];
    assert.deepEqual(await merge(base, reordered, [edit]), expected);
    assert.deepEqual(await merge(base, [edit], reordered), expected);
  }
});

test('Saved reorders sync, merge with opposite-side renames, and keep order across promotion', async () => {
  const fav = (id, savedOrder, name = id) => ({
    ...team(id, name),
    ...(savedOrder === undefined ? {} : { savedOrder }),
  });
  const base = [fav('a', 0), fav('b', 1)];
  const reordered = [fav('a', 1), fav('b', 0)];
  assert.deepEqual(await merge(base, reordered, base), reordered);
  assert.deepEqual(await merge(base, base, reordered), reordered);
  const renamed = [fav('a', 0, 'Renamed'), fav('b', 1)];
  const combined = [fav('a', 1, 'Renamed'), fav('b', 0)];
  assert.deepEqual(await merge(base, reordered, renamed), combined);
  assert.deepEqual(await merge(base, renamed, reordered), combined);
  const promoted = [team('a', 'Renamed'), fav('b', 1)];
  const afterPromote = await merge(base, reordered, promoted);
  assert.equal(afterPromote[0].collection, undefined);
  assert.equal(afterPromote[0].savedOrder, 1);
  const promotedIn = [{ ...team('a'), savedOrder: 4 }, fav('b', 1)];
  const inUse = [team('a'), fav('b', 1)];
  assert.deepEqual(await merge(inUse, inUse, promotedIn), promotedIn);
  assert.deepEqual(await merge(inUse, promotedIn, inUse), promotedIn);
  const starred = [
    { ...team('a'), favorite: true, savedOrder: 0 },
    { ...team('b'), favorite: true, savedOrder: 1 },
  ];
  const legacy = parseSavedTeams([
    { ...team('a'), collection: 'favorites', favoriteOrder: 0 },
    { ...team('b'), collection: 'favorites', favoriteOrder: 1 },
  ]);
  assert.deepEqual(await merge(starred, starred, legacy), starred);
});

test('deletion and promotion win over an opposite-side Wishlist reorder', async () => {
  const base = [ranked('wish', 0)];
  const reordered = [ranked('wish', 3)];
  assert.deepEqual(await merge(base, [], reordered), []);
  assert.deepEqual(await merge(base, reordered, []), []);

  const promoted = promote(base[0]);
  delete promoted.wishlistOrder;
  assert.deepEqual(await merge(base, [promoted], reordered), [promoted]);
  assert.deepEqual(await merge(base, reordered, [promoted]), [promoted]);
  const staleRank = { ...promoted, wishlistOrder: 17 };
  for (const result of [
    await merge(base, [staleRank], reordered),
    await merge(base, reordered, [staleRank]),
    await merge(null, [staleRank], []),
  ]) {
    assert.deepEqual(result, [promoted]);
    assert.equal(Object.hasOwn(result[0], 'wishlistOrder'), false);
  }
});

test('concurrent Wishlist reorders use per-record local changes and stable ties', async () => {
  const first = 'wish-alpha';
  const second = 'wish-beta';
  const base = [ranked('a', 0), ranked(first, 1), ranked(second, 2)];
  const local = [ranked('a', 1), ranked(first, 0), ranked(second, 2)];
  const remote = [ranked('a', 2), ranked(first, 1), ranked(second, 0)];
  const merged = await merge(base, local, remote);
  const reversed = await merge(
    base,
    [...local].reverse(),
    [...remote].reverse()
  );
  assert.deepEqual(merged, [
    ranked('a', 1),
    ranked(first, 0),
    ranked(second, 0),
  ]);
  assert.equal(await sameTeams(merged, reversed), true);
  for (const result of [merged, reversed]) {
    assert.deepEqual(
      orderedWishlist(result, 'doubles').map(({ id }) => id),
      [first, second, 'a']
    );
  }
});

test('Wishlist order reconciliation omits an absent winning rank', async () => {
  const base = [ranked('wish', 0)];
  const unranked = wishlisted('wish');
  const remote = ranked('wish', 2);
  const result = await merge(base, [unranked], [remote]);
  assert.deepEqual(result, [unranked]);
  assert.equal(Object.hasOwn(result[0], 'wishlistOrder'), false);

  const unrankedBase = [unranked];
  assert.deepEqual(await merge(unrankedBase, [unranked], [remote]), [remote]);
  assert.deepEqual(await merge(unrankedBase, [remote], [unranked]), [remote]);
});

test('first adoption and new shared IDs prefer defined remote Wishlist rank', async () => {
  const unranked = wishlisted('wish');
  for (const base of [null, []]) {
    for (const [local, remote, expected] of [
      [ranked('wish', 3), ranked('wish', 0), ranked('wish', 0)],
      [unranked, ranked('wish', 2), ranked('wish', 2)],
      [ranked('wish', 3), unranked, ranked('wish', 3)],
      [unranked, unranked, unranked],
    ]) {
      const result = await merge(base, [local], [remote]);
      assert.deepEqual(result, [expected]);
      if (expected.wishlistOrder === undefined)
        assert.equal(Object.hasOwn(result[0], 'wishlistOrder'), false);
    }
  }
  assert.deepEqual(await merge(null, [ranked('local', 4)], []), [
    ranked('local', 4),
  ]);
  assert.deepEqual(await merge(null, [], [ranked('remote', 5)]), [
    ranked('remote', 5),
  ]);
});

test('Wishlist content conflicts retain exact sets and reuse recovery IDs across rank changes', async () => {
  const base = [ranked('wish', 0)];
  const local = [ranked('wish', 1, 'Local')];
  const remote = [ranked('wish', 2, 'Remote')];
  remote[0].members[0].item = 'Life Orb';
  remote[0].members[0].set = 'Exact displaced set\nIVs: 0 Atk';
  const ids = new Map();
  const first = await merge(base, local, remote, ids);
  const retry = await merge(
    base,
    local,
    [{ ...remote[0], wishlistOrder: 3 }],
    ids
  );
  const unrankedRemote = { ...remote[0] };
  delete unrankedRemote.wishlistOrder;
  const retryUnranked = await merge(base, local, [unrankedRemote], ids);
  assert.equal(first.length, 2);
  assert.equal(retry.length, 2);
  assert.equal(retryUnranked.length, 2);
  assert.deepEqual(first[0], local[0]);
  assert.deepEqual(retry[0], local[0]);
  assert.equal(first[1].id, retry[1].id);
  assert.equal(first[1].id, retryUnranked[1].id);
  assert.equal(ids.size, 1);
  assert.equal(first[1].name, 'Remote (recovered)');
  assert.equal(first[1].wishlistOrder, 2);
  assert.equal(retry[1].wishlistOrder, 3);
  assert.equal(Object.hasOwn(retryUnranked[1], 'wishlistOrder'), false);
  assert.equal(retry[1].members[0].item, 'Life Orb');
  assert.equal(retry[1].members[0].set, 'Exact displaced set\nIVs: 0 Atk');
});

test('conflicts across collections retain each surviving source rank', async () => {
  const base = [ranked('wish', 0)];
  const local = ranked('wish', 3, 'Local');
  const promoted = promote(base[0]);
  delete promoted.wishlistOrder;
  const merged = await merge(base, [local], [promoted]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], local);
  assert.equal(merged[1].collection, undefined);
  assert.equal(Object.hasOwn(merged[1], 'wishlistOrder'), false);

  const cloud = { ...promoted, name: 'Cloud' };
  const adopted = await merge(null, [local], [cloud]);
  assert.deepEqual(adopted[0], cloud);
  assert.equal(adopted[1].name, 'Local (recovered)');
  assert.equal(adopted[1].collection, 'wishlist');
  assert.equal(adopted[1].wishlistOrder, 3);

  for (const [cloudWishlist, expectedRank] of [
    [ranked('wish', 5, 'Cloud'), 5],
    [wishlisted('wish', 'Cloud'), 3],
  ]) {
    const result = await merge(null, [local], [cloudWishlist]);
    assert.deepEqual(result[0], {
      ...cloudWishlist,
      wishlistOrder: expectedRank,
    });
    assert.equal(result[1].name, 'Local (recovered)');
    assert.equal(result[1].wishlistOrder, 3);
  }
});

test('concurrent current and favorite flags merge without recovery and keep one current team', async () => {
  const a = { ...team('a'), savedOrder: 0 };
  const b = { ...team('b'), savedOrder: 1 };
  const base = [a, b];
  const local = [
    { ...a, current: true },
    { ...b, name: 'Edited' },
  ];
  const remote = [a, { ...b, current: true, favorite: true }];
  const result = await merge(base, local, remote);
  assert.deepEqual(
    result.map(({ id, name, current, favorite }) => ({
      id,
      name,
      current,
      favorite,
    })),
    [
      { id: 'a', name: 'a', current: true, favorite: undefined },
      { id: 'b', name: 'Edited', current: undefined, favorite: true },
    ]
  );
});

test('a Wishlist team moved to Saved is not recovered after a relaunch and an edit', async () => {
  const saved = [promote(wishlisted('wish'))];
  const base = structuredClone(await digestTeams(saved));
  assert.equal(base[0].collection, undefined);
  const edited = [{ ...saved[0], record: { wins: 1, losses: 0 } }];
  const result = await mergeSavedTeams(
    base,
    edited,
    saved.map((entry) => ({ id: entry.id, team: entry })),
    new Map()
  );
  assert.deepEqual(
    result.map(({ name }) => name),
    ['wish']
  );
});

test('a recovered team never takes the Current marker', async () => {
  const base = [{ ...team('zz'), savedOrder: 0, current: true }];
  const result = await merge(
    base,
    [{ ...base[0], name: 'Local' }],
    [{ ...base[0], name: 'Remote' }]
  );
  assert.deepEqual(
    result.map(({ name, current }) => ({ name, current })),
    [
      { name: 'Local', current: true },
      { name: 'Remote (recovered)', current: undefined },
    ]
  );
});

test('merging keeps one Current marker per format', async () => {
  const single = (id) => ({
    ...team(id),
    original: { ...team(id).original, format: 'singles' },
    current: true,
  });
  const remote = [
    { ...team('d1'), current: true },
    { ...team('d2'), current: true },
    single('s1'),
    single('s2'),
  ];
  const result = await merge([], [], remote);
  const currents = result.filter((entry) => entry.current).map(({ id }) => id);
  assert.equal(currents.length, 2);
  assert.equal(currents.filter((id) => id.startsWith('d')).length, 1);
  assert.equal(currents.filter((id) => id.startsWith('s')).length, 1);
});

test('unchanged local teams keep their identity so the store can skip them', async () => {
  const base = [team('one'), team('two')];
  const local = structuredClone(base);
  const result = await merge(base, local, base);
  assert.equal(result[0], local[0]);
  assert.equal(result[1], local[1]);
  const renamed = [team('one', 'Edited'), local[1]];
  const next = await merge(base, renamed, base);
  assert.equal(next[0], renamed[0]);
  assert.equal(next[1], renamed[1]);
});

test('a remote represented only by its digest merges like its full copy', async () => {
  const base = [team('one'), ranked('two', 0), team('three')];
  const digests = await digestTeams(base);
  const edited = { ...base[2], name: 'Edited' };
  const cases = [
    base,
    [base[0], base[1]],
    [{ ...base[0], favorite: true }, base[1], base[2]],
    [base[0], base[1], edited],
    [...base, team('four')],
    [],
  ];
  for (const local of cases) {
    const full = await mergeSavedTeams(
      digests,
      local,
      base.map((entry) => ({ id: entry.id, team: entry })),
      new Map()
    );
    const standIn = await mergeSavedTeams(
      digests,
      local,
      base.map(({ id }) => ({ id })),
      new Map()
    );
    assert.deepEqual(standIn, full);
  }
  const mixed = await mergeSavedTeams(
    digests,
    [base[0], base[1], edited],
    [{ id: 'one' }, { id: 'two' }, { id: 'three', team: base[2] }],
    new Map()
  );
  assert.deepEqual(mixed, [base[0], base[1], edited]);
});

test('a remote digest needs a stored digest for its team', async () => {
  const stored = await digestTeams([team('one')]);
  await assert.rejects(
    mergeSavedTeams(null, [], [{ id: 'one' }], new Map()),
    /Cloud saved teams could not be read/
  );
  await assert.rejects(
    mergeSavedTeams(stored, [], [{ id: 'other' }], new Map()),
    /Cloud saved teams could not be read/
  );
});

test('only cloud teams that differ from the stored digests are fetched', async () => {
  const stored = await digestTeams([team('a'), team('b'), team('c')]);
  const hashes = stored.map(({ full }) => full);
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(idsToFetch(ids, hashes, stored), []);
  assert.deepEqual(
    idsToFetch(ids, [hashes[0], 'f'.repeat(32), hashes[2]], stored),
    ['b']
  );
  assert.deepEqual(
    idsToFetch([...ids, 'd'], [...hashes, 'e'.repeat(32)], stored),
    ['d']
  );
  assert.deepEqual(idsToFetch(ids, hashes, null), ids);
  assert.deepEqual(idsToFetch(ids, null, stored), ids);
});

test('team writes are capped per pass and the cloud list describes what was written', async () => {
  const doomed = Array.from({ length: 30 }, (_, i) => team(`gone${i}`));
  const edited = Array.from({ length: 100 }, (_, i) => team(`edit${i}`));
  const fresh = Array.from({ length: 150 }, (_, i) => team(`new${i}`));
  const held = await digestTeams([...doomed, ...edited]);
  const merged = [
    ...edited.map((entry) => ({ ...entry, name: 'Edited' })),
    ...fresh,
  ];
  const digests = await digestTeams(merged);
  const plan = planTeamWrites(held, merged, digests);
  assert.equal(plan.deletes.length, doomed.length);
  assert.equal(plan.writes.length + plan.deletes.length, TEAM_WRITE_LIMIT);
  assert.equal(plan.pending, true);
  assert.deepEqual(plan.cloud, digests.slice(0, plan.writes.length));

  const next = planTeamWrites(plan.cloud, merged, digests);
  assert.deepEqual(
    [next.writes.length, next.deletes.length, next.pending],
    [fresh.length - 70, 0, false]
  );
  assert.deepEqual(next.cloud, digests);

  const settled = planTeamWrites(next.cloud, merged, digests);
  assert.deepEqual(
    [settled.writes.length, settled.deletes.length, settled.pending],
    [0, 0, false]
  );
});

test('deferred edits keep their old cloud digest and deferred deletions stay listed', async () => {
  const old = [team('a'), team('b'), team('c'), team('d')];
  const held = await digestTeams(old);
  const merged = [
    { ...old[0], name: 'A2' },
    { ...old[1], name: 'B2' },
  ];
  const digests = await digestTeams(merged);

  const small = planTeamWrites(held, merged, digests, 1);
  assert.deepEqual(small.deletes, ['c']);
  assert.deepEqual(small.writes, []);
  assert.deepEqual(small.cloud, [held[0], held[1], held[3]]);
  assert.equal(small.pending, true);

  const mid = planTeamWrites(held, merged, digests, 3);
  assert.deepEqual(mid.deletes, ['c', 'd']);
  assert.deepEqual(mid.writes, [merged[0]]);
  assert.deepEqual(mid.cloud, [digests[0], held[1]]);
  assert.equal(mid.pending, true);

  const roomy = planTeamWrites(held, merged, digests, 4);
  assert.deepEqual(roomy.deletes, ['c', 'd']);
  assert.deepEqual(roomy.writes, merged);
  assert.deepEqual(roomy.cloud, digests);
  assert.equal(roomy.pending, false);
});
