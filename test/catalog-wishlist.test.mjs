import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import {
  createTeamStore,
  memoryBackend,
  SavedTeamError,
} from '../src/lib/team-store.ts';
import { newSavedTeam, saveTeam } from '../src/lib/workbench.ts';
import * as collections from '../src/lib/team-collections.ts';
import { canonicalSnapshot } from '../src/lib/team-history.ts';

const mocks = new Map([
  ['$app/navigation', 'export async function goto() {}'],
  ['$app/paths', 'export const resolve = (path) => path'],
  ['./sync.svelte', 'export async function pushNow() {}'],
  [
    './team-db',
    'export const teamStore = { teams: () => globalThis.testTeamStore.teams(), update: (plan) => globalThis.testTeamStore.update(plan) };',
  ],
]);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (!context.parentURL?.endsWith('/src/lib/saved-team-actions.ts'))
      return next(specifier, context);
    const source = mocks.get(specifier);
    if (source)
      return {
        url: `data:text/javascript,${encodeURIComponent(source)}`,
        shortCircuit: true,
      };
    if (
      specifier === './team-collections' ||
      specifier === './workbench' ||
      specifier === './team-store'
    )
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { toggleCatalogWishlist } =
  await import('../src/lib/saved-team-actions.ts');
hooks.deregister();

const globals = ['testTeamStore', 'confirm'].map((name) => [
  name,
  Object.getOwnPropertyDescriptor(globalThis, name),
]);
test.after(() => {
  for (const [name, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const pasteUrl = 'https://pokepast.es/abcdef1234567890';
const team = (id = 'catalog') => ({
  id,
  name: 'Catalog team',
  sheetIds: [],
  creator: '',
  regulation: 'M-C',
  publishedAt: '',
  pasteUrl,
  replicaCode: null,
  replicaStatus: '',
  reports: [],
  members: [
    'Weavile',
    'Rotom-Wash',
    'Amoonguss',
    'Incineroar',
    'Landorus-Therian',
    'Flutter Mane',
  ].map((pokemon) => ({
    pokemon,
    item: null,
    ability: null,
    moves: [],
    nature: null,
    spread: null,
  })),
  paste: null,
  pasteNotes: null,
});
const store = async (teams = []) => {
  const backend = memoryBackend(teams);
  const created = createTeamStore(backend);
  await created.load();
  backend.writes = 0;
  return Object.assign(created, { backend });
};
function install(teamStore) {
  globalThis.testTeamStore = teamStore;
  Object.defineProperty(globalThis, 'confirm', {
    configurable: true,
    writable: true,
    value: () => {
      throw new Error('Unexpected confirmation');
    },
  });
}

test('catalog toggle adds and removes without changing an in-use copy', async () => {
  const s = await store();
  const catalog = team();
  const inUse = newSavedTeam(catalog);
  await saveTeam(s, inUse);
  const inUseBefore = s.teams()[0];
  install(s);

  const added = await toggleCatalogWishlist(catalog);
  assert.equal(added.error, '');
  assert.ok(added.status);
  const bookmark = s.teams().find((entry) => entry.id !== inUse.id);
  await saveTeam(s, { ...bookmark, name: 'Edited copy' });
  const removed = await toggleCatalogWishlist(catalog);
  assert.equal(removed.error, '');
  assert.ok(removed.status);
  assert.deepEqual(s.teams(), [inUseBefore]);
});

test('catalog toggle matches a Wishlist copy by source URL and rejects multiple matches', async () => {
  const s = await store();
  const catalog = team();
  const imported = {
    ...newSavedTeam(team('imported')),
    origin: 'custom',
    collection: 'wishlist',
  };
  await saveTeam(s, imported);
  install(s);
  const removed = await toggleCatalogWishlist(catalog);
  assert.equal(removed.error, '');
  assert.ok(removed.status);
  assert.deepEqual(s.teams(), []);

  await saveTeam(s, imported);
  await saveTeam(s, { ...newSavedTeam(catalog), collection: 'wishlist' });
  const before = s.teams();
  const writes = s.backend.writes;
  assert.match(
    (await toggleCatalogWishlist(catalog)).error,
    /Multiple copies are in Wishlist/
  );
  assert.deepEqual(s.teams(), before);
  assert.equal(s.backend.writes, writes);
});

test('catalog toggle leaves existing data untouched on storage failure', async () => {
  const s = await store();
  const existing = newSavedTeam(team('existing'));
  await saveTeam(s, existing);
  const before = s.teams();
  s.backend.fail = true;
  install(s);
  assert.ok((await toggleCatalogWishlist(team())).error);
  assert.deepEqual(s.teams(), before);
});

const bookmark = (id) => ({
  ...newSavedTeam({ ...team(id), pasteUrl: '' }),
  id,
  collection: 'wishlist',
});

test('Wishlist ordering persists safely through edits and collection changes', async () => {
  const a = bookmark('A');
  a.name = 'Edited name';
  a.members[0].set = 'Edited raw set';
  a.sources = [{ name: 'Source', pasteUrl: team().pasteUrl, note: 'Kept' }];
  const initial = [
    a,
    newSavedTeam(team('mine')),
    bookmark('B'),
    newSavedTeam(team('mine-two')),
    bookmark('C'),
  ];
  const storage = await store(initial);
  const order = () =>
    collections.orderedWishlist(storage.teams(), 'doubles').map(({ id }) => id);
  const before = storage.teams();
  assert.deepEqual(order(), ['C', 'B', 'A']);
  assert.equal(storage.backend.writes, 0);
  const after = await collections.reorderWishlist(
    storage,
    ['A', 'C', 'B'],
    order(),
    'doubles'
  );
  assert.deepEqual(order(), ['A', 'C', 'B']);
  assert.equal(storage.backend.writes, 1);
  assert.deepEqual(
    storage.teams().map(({ wishlistOrder }) => wishlistOrder ?? null),
    [0, null, 2, null, 1]
  );
  for (const [index, entry] of before.entries()) {
    const actual = structuredClone(after[index]);
    delete actual.wishlistOrder;
    assert.deepEqual(actual, entry);
  }
  await collections.reorderWishlist(storage, order(), order(), 'doubles');
  assert.equal(storage.backend.writes, 1);
  const mine = before[1];
  await saveTeam(storage, { ...mine, name: 'Renamed', wishlistOrder: 88 });
  const inUse = storage.teams().filter(collections.isSavedTeam);
  assert.deepEqual(
    inUse.map(({ id }) => id),
    [mine.id, before[3].id]
  );
  assert.equal(Object.hasOwn(inUse[0], 'wishlistOrder'), false);
  const d = { ...team('D'), pasteUrl: '' };
  const added = await collections.addCatalogToWishlist(storage, d);
  assert.deepEqual(order(), [added.id, 'A', 'C', 'B']);
  const afterAdd = storage.backend.writes;
  assert.equal(
    (await collections.addCatalogToWishlist(storage, d)).id,
    added.id
  );
  assert.equal(storage.backend.writes, afterAdd);
  await saveTeam(storage, { ...a, name: 'New name' });
  await saveTeam(storage, { ...a, wishlistOrder: 99 });
  assert.equal(storage.teams().find(({ id }) => id === 'A').wishlistOrder, 0);
  const promoted = await collections.useWishlistedTeam(storage, 'C');
  assert.equal(Object.hasOwn(promoted, 'wishlistOrder'), false);
  assert.deepEqual(order(), [added.id, 'A', 'B']);
  const moved = await collections.moveSavedTeamToWishlist(
    storage,
    'C',
    canonicalSnapshot({ name: promoted.name, members: promoted.members })
  );
  assert.equal(Object.hasOwn(moved, 'wishlistOrder'), false);
  assert.deepEqual(order(), ['C', added.id, 'A', 'B']);
});

test('Wishlist reorder rejects stale and invalid lists without writing', async () => {
  const s = await store(['A', 'B', 'C'].map(bookmark));
  const initial = s.teams();
  const expected = ['C', 'B', 'A'];
  const invalidMessage =
    'Could not reorder Wishlist. Refresh the list and try again.';
  const staleMessage = 'Wishlist changed elsewhere. Refresh before reordering.';
  const rejects = (proposed, baseline, message) =>
    assert.rejects(
      collections.reorderWishlist(s, proposed, baseline, 'doubles'),
      (error) => error instanceof SavedTeamError && error.message === message
    );
  for (const ids of [
    ['C', 'B'],
    ['C', 'B', 'B'],
    ['C', 'B', 'foreign'],
    ['C', 'B', 'A', 'foreign'],
  ])
    await rejects(ids, expected, invalidMessage);
  await rejects(expected, ['B', 'C', 'A'], staleMessage);
  await rejects(expected, ['B', 'A'], staleMessage);
  assert.deepEqual(s.teams(), initial);
  assert.equal(s.backend.writes, 0);
  await collections.removeWishlistedTeam(s, 'C');
  const removed = s.teams();
  await rejects(expected.toReversed(), expected, staleMessage);
  assert.deepEqual(s.teams(), removed);
  assert.equal(s.backend.writes, 1);
});

test('Wishlist reorder preserves data on unreadable or failing storage', async () => {
  const failing = await store(['A', 'B'].map(bookmark));
  failing.backend.fail = true;
  const before = failing.teams();
  await assert.rejects(
    collections.reorderWishlist(failing, ['A', 'B'], ['B', 'A'], 'doubles'),
    (error) => !(error instanceof SavedTeamError)
  );
  assert.deepEqual(failing.teams(), before);
  const unavailable = createTeamStore(
    Object.assign(memoryBackend(), {
      load: async () => {
        throw new Error('unavailable');
      },
    })
  );
  await assert.rejects(unavailable.load());
  await assert.rejects(
    collections.reorderWishlist(unavailable, [], [], 'doubles'),
    /could not be read/
  );
  for (const wishlistOrder of [0.5, Number.MAX_SAFE_INTEGER + 1, '1', null]) {
    const backend = memoryBackend([{ ...bookmark('bad'), wishlistOrder }]);
    const unreadable = createTeamStore(backend);
    await assert.rejects(unreadable.load(), /untouched/);
    await assert.rejects(
      collections.reorderWishlist(unreadable, [], [], 'doubles'),
      /untouched/
    );
    assert.equal(backend.writes, 0);
  }
});

test('equal Wishlist ranks sort by IDs independently of input order', () => {
  const entries = ['c', 'a', 'b'].map((id) => ({
    ...newSavedTeam(team(id)),
    id,
    collection: 'wishlist',
    wishlistOrder: 1,
  }));
  const ids = (teams) =>
    collections.orderedWishlist(teams, 'doubles').map(({ id }) => id);
  assert.deepEqual(ids(entries), ['a', 'b', 'c']);
  assert.deepEqual(ids(entries.toReversed()), ids(entries));
});
