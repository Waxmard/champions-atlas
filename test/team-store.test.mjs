import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { digestTeam, digestTeams } from '../src/lib/team-digest.ts';
import { canonicalSnapshot } from '../src/lib/team-history.ts';
import {
  SavedTeamError,
  createTeamStore,
  memoryBackend,
  savedTeamsLimitError,
} from '../src/lib/team-store.ts';
import {
  MAX_SAVED_TEAMS,
  deleteTeam,
  newSavedTeam,
  saveTeam,
} from '../src/lib/workbench.ts';

const member = (pokemon) => ({
  pokemon,
  item: 'Item',
  ability: 'Ability',
  nature: 'Adamant',
  spread: '32 HP',
  moves: ['Protect', 'Fake Out'],
});
const team = (id) => ({
  ...newSavedTeam({
    id,
    name: id,
    regulation: 'M-B',
    publishedAt: '2026-09-01',
    paste: null,
    pasteUrl: 'https://pokepast.es/0000000000000000',
    members: Array.from({ length: 6 }, (_, i) => member(`Pokemon${i}`)),
    reports: [],
  }),
  id,
});
const ids = (list) => list.map((entry) => entry.id);
const loaded = async (teams = []) => {
  const backend = memoryBackend(teams);
  const store = createTeamStore(backend);
  await store.load();
  return { backend, store };
};

test('the 2,001st team is rejected with the limit message and nothing is written', async () => {
  const { backend, store } = await loaded(
    Array.from({ length: MAX_SAVED_TEAMS }, (_, i) => team(`team-${i}`))
  );
  const before = store.teams();
  const writes = backend.writes;
  assert.equal(before.length, MAX_SAVED_TEAMS);
  assert.match(savedTeamsLimitError, /2,000 saved teams/);
  await assert.rejects(
    saveTeam(store, team('one-too-many')),
    (error) =>
      error instanceof SavedTeamError && error.message === savedTeamsLimitError
  );
  assert.equal(store.teams(), before);
  assert.equal(backend.writes, writes);
  const edited = await saveTeam(store, {
    ...before[0],
    name: 'Edited at the limit',
  });
  assert.equal(edited.length, MAX_SAVED_TEAMS);
  assert.equal(edited[0].name, 'Edited at the limit');
});

test('a failed commit rejects and leaves the list, the disk, and the queue intact', async () => {
  const { backend, store } = await loaded([team('a')]);
  const before = store.teams();
  const stored = await backend.load();
  backend.fail = true;
  await assert.rejects(saveTeam(store, team('b')), /Quota exceeded/);
  await assert.rejects(deleteTeam(store, 'a'), /Quota exceeded/);
  assert.equal(store.teams(), before);
  assert.deepEqual(await backend.load(), stored);
  backend.fail = false;
  assert.deepEqual(ids(await saveTeam(store, team('b'))), ['a', 'b']);
});

test('queued writes each plan against the result of the one before', async () => {
  const { backend, store } = await loaded();
  const seen = [];
  const append = (entry) => (teams) => {
    seen.push(ids(teams));
    return { teams: [...teams, entry] };
  };
  const results = await Promise.all([
    store.update(append(team('a'))),
    store.update(append(team('b'))),
    store.update(async (teams) => {
      await Promise.resolve();
      return append(team('c'))(teams);
    }),
  ]);
  assert.deepEqual(seen, [[], ['a'], ['a', 'b']]);
  assert.deepEqual(results.map(ids), [['a'], ['a', 'b'], ['a', 'b', 'c']]);
  await assert.rejects(
    store.update(() => {
      throw new Error('plan failed');
    }),
    /plan failed/
  );
  assert.deepEqual(ids(await store.update(append(team('d')))), [
    'a',
    'b',
    'c',
    'd',
  ]);
  const writes = backend.writes;
  assert.equal(await store.update(() => null), store.teams());
  assert.equal(backend.writes, writes);
  await assert.rejects(
    store.update(() => ({ teams: [team('a'), team('a')] })),
    /Duplicate saved team IDs/
  );
  assert.equal(backend.writes, writes);
});

test('an unreadable record blocks every read and write and is never overwritten', async () => {
  const good = team('good');
  const bad = { ...team('bad'), members: [] };
  const backend = memoryBackend([good, bad]);
  const store = createTeamStore(backend);
  assert.throws(() => store.teams(), /untouched/);
  await assert.rejects(store.load(), /untouched/);
  assert.throws(() => store.teams(), /untouched/);
  await assert.rejects(saveTeam(store, team('new')), /untouched/);
  await assert.rejects(deleteTeam(store, 'good'), /untouched/);
  await assert.rejects(store.switchOwner('a', 'b'), /untouched/);
  assert.equal(backend.writes, 0);
  assert.deepEqual(await backend.load(), [good, bad]);
  await assert.rejects(
    createTeamStore(memoryBackend([team('a'), team('a')])).load(),
    /Duplicate saved team IDs/
  );
});

test('stored teams are deeply frozen and unchanged teams keep their identity', async () => {
  const { backend, store } = await loaded([team('a'), team('b')]);
  const [a, b] = store.teams();
  assert.throws(() => {
    a.name = 'x';
  }, TypeError);
  assert.throws(() => {
    a.members[0].pokemon = 'x';
  }, TypeError);
  assert.throws(() => {
    a.original.members.push(member('Extra'));
  }, TypeError);
  assert.throws(() => store.teams().push(a), TypeError);

  const edited = structuredClone(b);
  edited.name = 'Edited';
  const result = await saveTeam(store, edited);
  assert.equal(result[0], a);
  assert.equal(result[1].name, 'Edited');
  assert.throws(() => {
    result[1].name = 'x';
  }, TypeError);
  assert.throws(() => result.push(a), TypeError);
  edited.name = 'The caller keeps a mutable object';
  edited.members[0].pokemon = 'Mutable';

  const writes = backend.writes;
  assert.equal(await saveTeam(store, structuredClone(result[1])), result);
  assert.equal(backend.writes, writes);
});

test('records that validate to a different shape are rewritten once at load', async () => {
  const legacy = { ...team('fav'), collection: 'favorites', favoriteOrder: 3 };
  const backend = memoryBackend([legacy]);
  const store = createTeamStore(backend);
  await store.load();
  const [entry] = store.teams();
  assert.equal(entry.favorite, true);
  assert.equal(entry.savedOrder, 3);
  assert.equal(Object.hasOwn(entry, 'collection'), false);
  assert.equal(Object.hasOwn(entry, 'favoriteOrder'), false);
  assert.equal(backend.writes, 1);
  assert.deepEqual((await backend.load())[0], entry);
  await store.load();
  assert.equal(backend.writes, 1);

  const readOnly = memoryBackend([legacy]);
  readOnly.fail = true;
  const survivor = createTeamStore(readOnly);
  await survivor.load();
  assert.equal(survivor.teams()[0].favorite, true);
  assert.equal((await readOnly.load())[0].collection, 'favorites');
});

test('commits carry only changed teams, and an order only when the id sequence changed', async () => {
  const inner = memoryBackend([team('a'), team('b'), team('c')]);
  const commits = [];
  const store = createTeamStore({
    ...inner,
    commit: (write) => {
      commits.push(write);
      return inner.commit(write);
    },
  });
  await store.load();
  commits.length = 0;
  await saveTeam(store, { ...structuredClone(store.teams()[1]), name: 'B2' });
  await deleteTeam(store, 'a');
  await store.update((teams) => ({ teams: [...teams].reverse() }));
  await saveTeam(store, team('d'));
  await store.update((teams) => ({
    teams,
    base: { owner: 'o', digests: [] },
  }));
  await store.update((teams) => ({ teams }));
  assert.deepEqual(
    commits.map(({ put, remove, order, base }) => ({
      put: ids(put),
      remove,
      order,
      base,
    })),
    [
      { put: ['b'], remove: [], order: undefined, base: undefined },
      { put: [], remove: ['a'], order: ['b', 'c'], base: undefined },
      { put: [], remove: [], order: ['c', 'b'], base: undefined },
      { put: ['d'], remove: [], order: ['c', 'b', 'd'], base: undefined },
      {
        put: [],
        remove: [],
        order: undefined,
        base: { owner: 'o', digests: [] },
      },
    ]
  );
  assert.deepEqual(ids(await inner.load()), ['c', 'b', 'd']);
});

test('base digests and account stashes follow the working list', async () => {
  const { backend, store } = await loaded([team('a')]);
  const digest = await digestTeam(store.teams()[0]);
  await store.update((teams) => ({
    teams,
    base: { owner: 'one', digests: [digest] },
  }));
  assert.deepEqual(await store.base('one'), [digest]);
  await store.update((teams) => ({
    teams,
    base: { owner: 'one', digests: null },
  }));
  assert.equal(await store.base('one'), null);

  await store.switchOwner('one', 'two');
  assert.deepEqual(store.teams(), []);
  await saveTeam(store, team('b'));
  await store.switchOwner('two', 'one');
  assert.deepEqual(ids(store.teams()), ['a']);
  assert.throws(() => store.teams().push(team('c')), TypeError);

  const before = store.teams();
  backend.fail = true;
  await assert.rejects(store.switchOwner('one', 'two'), /Quota exceeded/);
  assert.equal(store.teams(), before);
  backend.fail = false;
  await store.switchOwner('one', 'two');
  assert.deepEqual(ids(store.teams()), ['b']);
});

test('digests hash content apart from metadata and are memoized per team object', async () => {
  const { store } = await loaded([team('a'), team('b')]);
  const [a, b] = store.teams();
  const digest = await digestTeam(a);
  const sha = (text) =>
    createHash('sha256').update(text).digest('hex').slice(0, 32);
  assert.equal(digest.full, sha(canonicalSnapshot(a)));
  assert.match(digest.content, /^[0-9a-f]{32}$/);
  assert.deepEqual(Object.keys(digest), ['id', 'full', 'content']);
  assert.equal(digestTeam(a), digestTeam(a));
  assert.deepEqual(
    (await digestTeams([a, b])).map((entry) => entry.id),
    ['a', 'b']
  );

  const reordered = Object.fromEntries(Object.entries(a).reverse());
  assert.equal((await digestTeam(reordered)).full, digest.full);

  const starred = await digestTeam({
    ...a,
    favorite: true,
    savedOrder: 0,
    current: true,
  });
  assert.equal(starred.content, digest.content);
  assert.notEqual(starred.full, digest.full);
  assert.deepEqual(starred, {
    id: 'a',
    full: starred.full,
    content: digest.content,
    savedOrder: 0,
    current: true,
    favorite: true,
  });
  const wished = await digestTeam({
    ...a,
    collection: 'wishlist',
    wishlistOrder: 0,
  });
  assert.equal(wished.collection, 'wishlist');
  assert.equal(wished.wishlistOrder, 0);

  const renamed = await digestTeam({ ...a, name: 'Other' });
  assert.notEqual(renamed.content, digest.content);
  assert.notEqual(renamed.full, digest.full);
});
