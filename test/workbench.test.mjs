import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_SAVED_TEAMS,
  deleteTeam,
  exportPaste,
  newCustomTeam,
  newSavedTeam,
  parseSavedTeams,
  saveTeam,
  setText,
} from '../src/lib/workbench.ts';
import { createTeamStore, memoryBackend } from '../src/lib/team-store.ts';
import {
  championsSpreadTotal,
  formatChampionsSpread,
  parseChampionsSpread,
  parseCustomPaste,
  parsePaste,
} from '../src/lib/paste.ts';

const member = (pokemon, item = 'Item') => ({
  pokemon,
  item,
  ability: 'Ability',
  nature: 'Adamant',
  spread: '32 HP',
  moves: ['Protect', 'Fake Out'],
});
const team = (id = 'original', regulation = 'M-B') => ({
  id,
  name: id,
  regulation,
  publishedAt: '2026-09-01',
  paste: null,
  pasteUrl: 'https://pokepast.es/0000000000000000',
  members: Array.from({ length: 6 }, (_, i) => member(`Pokemon${i}`)),
  reports: [],
});
const storeWith = async (teams = []) => {
  const backend = memoryBackend(teams);
  const store = createTeamStore(backend);
  await store.load();
  return { backend, store };
};

test('saved team preserves original and raw export fields', () => {
  const source = team();
  source.members[0].set =
    'Nickname (Pokemon0) @ Item\nAbility: Ability\nIVs: 0 Atk\nEVs: 32 HP\nAdamant Nature\n- Protect\n- Fake Out';
  const saved = newSavedTeam(source);
  saved.changeSlot = 5;
  const snapshot = JSON.stringify(saved.original);
  saved.members[5] = member('Replacement');
  assert.equal(JSON.stringify(saved.original), snapshot);
  assert.equal(saved.members[5].pokemon, 'Replacement');
  const paste = exportPaste(saved.members);
  assert.match(paste, /Nickname \(Pokemon0\)/);
  assert.doesNotMatch(paste, /IVs:/);
  assert.equal(parsePaste(paste).length, 6);
});

test('saved teams round-trip, preserve other teams, and never overwrite corrupt or unavailable storage', async () => {
  const { backend, store } = await storeWith();
  const first = newSavedTeam(team());
  await saveTeam(store, first);
  const second = newSavedTeam(team('second'));
  await saveTeam(store, second);
  const vrSource = team('vr-source');
  vrSource.pasteUrl = 'https://www.vrpastes.com/qZK7HCqj';
  const vr = newSavedTeam(vrSource);
  const snapshot = structuredClone(vr.original.members);
  await saveTeam(store, vr);
  const reloaded = store.teams().find((saved) => saved.id === vr.id);
  assert.equal(reloaded.original.pasteUrl, vrSource.pasteUrl);
  assert.equal(reloaded.sources[0].pasteUrl, vrSource.pasteUrl);
  assert.deepEqual(reloaded.original.members, snapshot);
  for (const invalid of [
    'https://fakevrpastes.com/qZK7HCqj',
    'https://user@www.vrpastes.com/qZK7HCqj',
    'https://www.vrpastes.com/qZK7HCqj/extra',
    'https://www.vrpastes.com/qZK7HCqj\n',
  ]) {
    const bad = structuredClone(vr);
    bad.sources[0].pasteUrl = invalid;
    const before = store.teams();
    const writes = backend.writes;
    await assert.rejects(saveTeam(store, bad));
    assert.equal(store.teams(), before);
    assert.equal(backend.writes, writes);
  }
  first.name = 'Edited';
  await saveTeam(store, first);
  assert.equal(store.teams().length, 3);
  assert.equal(
    store.teams().find((team) => team.id === first.id).name,
    'Edited'
  );
  const pochSource = {
    ...team('poch-source', 'Unknown'),
    pasteUrl: '',
    paste: null,
    reports: [
      {
        event: 'Sketch Academy Sunday Regulation M-C Tournament',
        rank: '2nd',
        sourceUrl: 'https://x.com/example/status/2106083996589555887',
      },
    ],
  };
  const poch = newSavedTeam(pochSource);
  await saveTeam(store, poch);
  const loadedPoch = store.teams().find((saved) => saved.id === poch.id);
  assert.deepEqual(loadedPoch.original.reports, pochSource.reports);
  assert.deepEqual(loadedPoch.original.members, pochSource.members);
  assert.deepEqual(loadedPoch.sources, []);
  const originalSnapshot = JSON.stringify(loadedPoch.original);
  const editedPoch = structuredClone(loadedPoch);
  editedPoch.members[2] = member('Replacement');
  editedPoch.members[0].set = 'Edited set';
  assert.equal(JSON.stringify(editedPoch.original), originalSnapshot);
  await saveTeam(store, editedPoch);
  const reloadedPoch = store.teams().find((saved) => saved.id === poch.id);
  assert.deepEqual(reloadedPoch.original.reports, pochSource.reports);
  assert.deepEqual(reloadedPoch.original.members, pochSource.members);
  assert.equal(reloadedPoch.members[2].pokemon, 'Replacement');
  assert.deepEqual(reloadedPoch.sources, []);

  const before = store.teams();
  const stored = await backend.load();
  backend.fail = true;
  await assert.rejects(saveTeam(store, { ...first, name: 'Unsaved' }), /Quota/);
  assert.equal(store.teams(), before);
  assert.deepEqual(await backend.load(), stored);
  backend.fail = false;

  const unreadable = memoryBackend([{ ...first, members: [] }]);
  const unavailable = createTeamStore(unreadable);
  await assert.rejects(unavailable.load(), /untouched/);
  await assert.rejects(saveTeam(unavailable, first), /untouched/);
  assert.equal(unreadable.writes, 0);
  assert.throws(
    () => parseSavedTeams([{ ...first, members: [] }]),
    /untouched/
  );
});

test('saved Wishlist ranks are validated and protected from stale saves', async () => {
  const existing = {
    ...newSavedTeam(team('ranked')),
    collection: 'wishlist',
    wishlistOrder: 7,
  };
  const inUse = {
    ...newSavedTeam(team('in-use')),
    collection: 'my-teams',
    wishlistOrder: 9,
  };
  const { backend, store } = await storeWith([existing, inUse]);
  const entry = (list, { id }) => list.find((team) => team.id === id);
  const stale = structuredClone(existing);
  delete stale.wishlistOrder;
  stale.original.name = 'Untrusted original';
  let saved = entry(await saveTeam(store, stale), existing);
  assert.equal(saved.wishlistOrder, 7);
  assert.deepEqual(saved.original, existing.original);
  saved = entry(
    await saveTeam(store, { ...stale, wishlistOrder: 3 }),
    existing
  );
  assert.equal(saved.wishlistOrder, 7);
  saved = entry(
    await saveTeam(store, { ...saved, collection: 'my-teams' }),
    existing
  );
  assert.equal(Object.hasOwn(saved, 'wishlistOrder'), false);
  saved = entry(
    await saveTeam(store, { ...existing, wishlistOrder: 3 }),
    existing
  );
  assert.equal(Object.hasOwn(saved, 'wishlistOrder'), false);
  const fresh = {
    ...newSavedTeam(team('new')),
    collection: 'wishlist',
    wishlistOrder: 4,
  };
  saved = entry(await saveTeam(store, fresh), fresh);
  assert.equal(Object.hasOwn(saved, 'wishlistOrder'), false);
  saved = entry(await saveTeam(store, inUse), inUse);
  assert.equal(Object.hasOwn(saved, 'wishlistOrder'), false);
  const unchanged = store.teams();
  const writesBeforeErrors = backend.writes;
  for (const wishlistOrder of [0.5, Number.MAX_SAFE_INTEGER + 1, '1', null]) {
    assert.throws(
      () => parseSavedTeams([{ ...existing, wishlistOrder }]),
      /untouched/
    );
    await assert.rejects(
      saveTeam(store, { ...existing, wishlistOrder }),
      /untouched/
    );
  }
  for (const wishlistOrder of [
    Number.MIN_SAFE_INTEGER,
    0,
    Number.MAX_SAFE_INTEGER,
  ]) {
    assert.equal(
      parseSavedTeams([{ ...existing, wishlistOrder }])[0].wishlistOrder,
      wishlistOrder
    );
  }
  assert.equal(store.teams(), unchanged);
  assert.equal(backend.writes, writesBeforeErrors);
});

test('delete saved team preserves remaining teams and corrupt data', async () => {
  const first = newSavedTeam(team('first'));
  const second = newSavedTeam(team('second'));
  const { backend, store } = await storeWith([first, second]);

  assert.deepEqual(await deleteTeam(store, first.id), [second]);
  assert.deepEqual(await backend.load(), [second]);
  const writesBeforeMissing = backend.writes;
  assert.deepEqual(await deleteTeam(store, 'missing'), [second]);
  assert.equal(backend.writes, writesBeforeMissing);

  assert.deepEqual(await deleteTeam(store, second.id), []);
  assert.deepEqual(await backend.load(), []);

  const corrupt = memoryBackend([{ ...first, members: [] }]);
  const unreadable = createTeamStore(corrupt);
  await assert.rejects(unreadable.load(), /untouched/);
  await assert.rejects(deleteTeam(unreadable, 'missing'), /untouched/);
  assert.equal(corrupt.writes, 0);

  await saveTeam(store, first);
  await saveTeam(store, second);
  const beforeFailedWrite = store.teams();
  backend.fail = true;
  await assert.rejects(deleteTeam(store, first.id), /Quota exceeded/);
  assert.equal(store.teams(), beforeFailedWrite);
});

test('old saved teams load without retaining obsolete locks or losing original and edits', async () => {
  const saved = newSavedTeam(team());
  saved.members[0].set =
    'Pokemon0 @ Item\nAbility: Ability\nLevel: 50\nTera Type: Fire\nIVs: 0 Atk\nEVs: 32 HP\nAdamant Nature\n- Protect';
  saved.original.members[0].set = saved.members[0].set;
  saved.original.paste = saved.members[0].set;
  saved.original.cachedAt = '2026-09-01T00:00:00Z';
  saved.members[0].flavor = 'keep-member';
  saved.sources[0].note = 'keep-source';
  const { changeSlot, ...old } = saved;
  assert.equal(changeSlot, null);
  const raw = JSON.stringify([
    {
      ...old,
      targetRegulation: 'M-C',
      locks: [{ pokemon: 'Pokemon0', item: '', ability: '', moves: [] }],
    },
  ]);
  assert.deepEqual(parseSavedTeams(JSON.parse(raw)), [saved]);
  const loaded = parseSavedTeams(JSON.parse(raw))[0];
  assert.equal(loaded.original.paste, saved.original.paste);
  assert.equal(loaded.original.cachedAt, '2026-09-01T00:00:00Z');
  assert.equal(loaded.members[0].flavor, 'keep-member');
  assert.equal(loaded.sources[0].note, 'keep-source');
  assert.match(loaded.original.paste, /Level: 50/);
  for (const text of [
    setText(loaded.members[0]),
    exportPaste(loaded.members),
    exportPaste(loaded.original.members),
  ]) {
    assert.doesNotMatch(text, /IVs:|Level:|Tera Type:/);
    assert.match(text, /Ability: Ability/);
    assert.match(text, /EVs: 32 HP/);
    assert.match(text, /- Protect/);
  }
  const { store } = await storeWith(JSON.parse(raw));
  await saveTeam(store, loaded);
  const reloaded = store.teams()[0];
  assert.equal(reloaded.changeSlot, null);
  assert.equal(reloaded.original.cachedAt, '2026-09-01T00:00:00Z');
  assert.equal(reloaded.members[0].flavor, 'keep-member');
  assert.equal(reloaded.sources[0].note, 'keep-source');
  assert.equal(reloaded.original.paste, saved.original.paste);
  assert.throws(
    () => parseSavedTeams([{ ...saved, changeSlot: 6 }]),
    /untouched/
  );
});

test('saveTeam rejects empty-normalizing and duplicate species without touching storage', async () => {
  const { backend, store } = await storeWith();
  await saveTeam(store, newSavedTeam(team()));
  const original = store.teams();
  const writes = backend.writes;

  const empty = newSavedTeam(team('empty'));
  empty.members[0].pokemon = '!!!';
  await assert.rejects(saveTeam(store, empty), /untouched/);
  assert.equal(store.teams(), original);
  assert.equal(backend.writes, writes);

  const duplicate = newSavedTeam(team('duplicate'));
  duplicate.members[0].pokemon = 'Pikachu';
  duplicate.members[1].pokemon = 'pikachu';
  await assert.rejects(saveTeam(store, duplicate), /untouched/);
  assert.equal(store.teams(), original);
  assert.equal(backend.writes, writes);
});

test('parseSavedTeams rejects oversized and duplicate-ID lists', () => {
  const many = Array.from({ length: MAX_SAVED_TEAMS + 1 }, (_, i) =>
    newSavedTeam(team(`team${i}`))
  );
  assert.throws(() => parseSavedTeams(many), /Saved teams could not be read/);

  const a = newSavedTeam(team());
  const b = newSavedTeam(team());
  b.id = a.id;
  assert.throws(() => parseSavedTeams([a, b]), /Duplicate saved team IDs/);
  assert.throws(() => parseSavedTeams({}), /untouched/);
});

const pasteFor = (evs) =>
  Array.from(
    { length: 6 },
    (_, i) =>
      `Pokemon${i} @ Item\nAbility: Ability\nEVs: ${evs}\nAdamant Nature\n- One\n- Two\n- Three\n- Four`
  ).join('\n\n');

test('custom teams validate paste and preserve independent snapshots and empty source metadata through storage', async () => {
  const paste = pasteFor('32 HP');
  const custom = newCustomTeam('  Mine  ', 'M-C', paste, 'doubles');
  assert.throws(() => newCustomTeam('  ', 'M-C', paste, 'doubles'), /name/);
  assert.throws(
    () =>
      newCustomTeam(
        'Mine',
        'M-C',
        paste.replace('EVs: 32 HP\n', ''),
        'doubles'
      ),
    /missing EVs/
  );
  assert.equal(custom.name, 'Mine');
  assert.equal(custom.original.name, 'Mine');
  assert.equal(custom.original.id, custom.id);
  assert.equal(custom.original.pasteUrl, '');
  assert.deepEqual(custom.sources, []);
  assert.equal(parseCustomPaste(custom.original.paste).length, 6);
  custom.members[0].item = 'Changed';
  assert.equal(custom.original.members[0].item, 'Item');
  const { store } = await storeWith();
  await saveTeam(store, custom);
  assert.deepEqual(store.teams(), [custom]);
  const invalid = { ...custom, sources: [{ name: 'No URL', pasteUrl: '' }] };
  await assert.rejects(saveTeam(store, invalid), /untouched/);
});

test('legacy Favorites read as starred Saved teams and Saved order survives legacy moves', async () => {
  const paste = pasteFor('32 HP / 32 Atk / 2 Spe');
  const base = newCustomTeam('Fav', 'M-C', paste, 'doubles');
  const { backend, store } = await storeWith([
    { ...base, collection: 'favorites', favoriteOrder: 2 },
  ]);
  const [legacy] = store.teams();
  assert.equal(legacy.collection, undefined);
  assert.equal(legacy.favorite, true);
  assert.equal(legacy.savedOrder, 2);
  assert.equal(Object.hasOwn(legacy, 'favoriteOrder'), false);
  assert.equal(backend.writes, 1);
  for (const collection of ['my-teams', 'saved']) {
    assert.equal(
      Object.hasOwn(
        parseSavedTeams([{ ...base, collection }])[0],
        'collection'
      ),
      false
    );
  }
  const renamed = (
    await saveTeam(store, { ...legacy, name: 'Renamed', savedOrder: 99 })
  )[0];
  assert.equal(renamed.savedOrder, 2);
  const moved = (
    await saveTeam(store, { ...renamed, collection: 'my-teams' })
  )[0];
  assert.equal(moved.savedOrder, 2);
  assert.equal(moved.favorite, true);
  const wishlisted = (
    await saveTeam(store, { ...moved, collection: 'wishlist' })
  )[0];
  assert.equal(Object.hasOwn(wishlisted, 'savedOrder'), false);
});

test('generateUUID produces valid RFC4122 v4 UUID', () => {
  const team = newSavedTeam({
    id: 'test',
    name: 'Test',
    regulation: 'M-C',
    pasteUrl: '',
    members: [],
    paste: null,
  });
  assert.match(
    team.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  );
});

test('generateUUID falls back when crypto.randomUUID is undefined (insecure context)', () => {
  const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  Object.defineProperty(crypto, 'randomUUID', {
    value: undefined,
    configurable: true,
  });
  try {
    assert.equal(typeof crypto.randomUUID, 'undefined');
    const team = newSavedTeam({
      id: 'test',
      name: 'Test',
      regulation: 'M-C',
      pasteUrl: '',
      members: [],
      paste: null,
    });
    assert.match(
      team.id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  } finally {
    if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor);
    else Reflect.deleteProperty(crypto, 'randomUUID');
    assert.equal(typeof crypto.randomUUID, 'function');
  }
});

test('strict Champions spreads parse, format, and total six ordered stats', () => {
  const spread = parseChampionsSpread(
    '2 Spe / 32 SpA / 0 Def / 32 HP / 0 SpD / 0 Atk'
  );
  assert.deepEqual(spread, {
    HP: 32,
    Atk: 0,
    Def: 0,
    SpA: 32,
    SpD: 0,
    Spe: 2,
  });
  assert.equal(formatChampionsSpread(spread), '32 HP / 32 SpA / 2 Spe');
  for (const total of [64, 65, 66, 67])
    assert.equal(championsSpreadTotal({ ...spread, HP: total - 34 }), total);
  for (const invalid of [
    '33 HP',
    '-1 HP',
    '1.5 HP',
    '1 HP / 2 HP',
    '1 Special',
  ])
    assert.equal(parseChampionsSpread(invalid), null);
});
