import assert from 'node:assert/strict';
import test from 'node:test';
import { digestTeams } from '../src/lib/team-digest.ts';
import { importLegacyTeams, legacyTeamsKey } from '../src/lib/team-import.ts';
import { createTeamStore } from '../src/lib/team-store.ts';
import { memoryBackend } from './fixtures/memory-backend.mjs';
import { newSavedTeam, parseSavedTeams } from '../src/lib/workbench.ts';

const ownerKey = 'champions-atlas:sync-owner:v2';
const recordKey = (owner) => `champions-atlas:sync:v2:${owner}`;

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
const [a, b, c] = ['a', 'b', 'c'].map(team);
const ids = (list) => list.map((entry) => entry.id);

const fakeStorage = (initial) => {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
};
const snapshot = (storage) => Object.fromEntries(storage.entries);

const legacy = () => ({
  [legacyTeamsKey]: JSON.stringify([a, b]),
  [ownerKey]: 'proj:me',
  [recordKey('proj:me')]: JSON.stringify({
    base: [a],
    local: [a, b],
    setsBase: null,
    setsLocal: [],
    extra: { keep: true },
  }),
  [recordKey('proj:other')]: JSON.stringify({
    base: null,
    local: [c],
    setsBase: [],
    setsLocal: [],
  }),
  'champions-atlas:unrelated': 'kept',
});
const cleaned = {
  [ownerKey]: 'proj:me',
  [recordKey('proj:me')]: JSON.stringify({
    setsBase: null,
    setsLocal: [],
    extra: { keep: true },
  }),
  [recordKey('proj:other')]: JSON.stringify({ setsBase: [], setsLocal: [] }),
  'champions-atlas:unrelated': 'kept',
};

test('teams, digests and stashes arrive in one backend write and cleanup leaves only the other keys', async () => {
  const storage = fakeStorage(legacy());
  const backend = memoryBackend();
  await importLegacyTeams(storage, backend);
  assert.equal(backend.writes, 1);
  assert.equal(await backend.migrated(), true);
  assert.deepEqual(snapshot(storage), cleaned);

  const store = createTeamStore(backend);
  await store.load();
  assert.deepEqual(ids(store.teams()), ['a', 'b']);
  assert.deepEqual(store.teams(), parseSavedTeams([a, b]));
  assert.equal(backend.writes, 1);

  const expected = await digestTeams(parseSavedTeams([a]));
  assert.match(expected[0].full, /^[0-9a-f]{32}$/);
  assert.deepEqual(await backend.base('proj:me'), expected);
  assert.equal(await backend.base('proj:other'), null);
  assert.deepEqual(ids(await backend.switchOwner('x', 'proj:other')), ['c']);
  assert.deepEqual(await backend.switchOwner('y', 'proj:me'), []);
});

test('a failing backend write rejects and leaves localStorage untouched', async () => {
  const initial = legacy();
  const storage = fakeStorage(initial);
  const backend = memoryBackend();
  backend.fail = true;
  await assert.rejects(importLegacyTeams(storage, backend), /Quota exceeded/);
  assert.deepEqual(snapshot(storage), initial);
  assert.equal(await backend.migrated(), false);
});

test('unreadable legacy teams leave localStorage untouched and import nothing', async () => {
  for (const unreadable of [
    '{broken',
    '{}',
    JSON.stringify([{ ...a, members: [] }]),
    JSON.stringify([a, a]),
  ]) {
    const initial = { ...legacy(), [legacyTeamsKey]: unreadable };
    const storage = fakeStorage(initial);
    const backend = memoryBackend();
    await assert.rejects(importLegacyTeams(storage, backend));
    assert.deepEqual(snapshot(storage), initial);
    assert.equal(backend.writes, 0);
    assert.equal(await backend.migrated(), false);
    assert.deepEqual(await backend.load(), []);
  }
});

test('cleanup that stops midway finishes on the next run without touching the backend again', async () => {
  for (const failing of ['setItem', 'removeItem']) {
    const storage = fakeStorage(legacy());
    const backend = memoryBackend();
    const working = storage[failing];
    storage[failing] = () => {
      throw new Error('app closed');
    };
    await assert.rejects(importLegacyTeams(storage, backend), /app closed/);
    assert.equal(backend.writes, 1);
    assert.equal(await backend.migrated(), true);
    assert.notEqual(storage.getItem(legacyTeamsKey), null);
    storage[failing] = working;
    const stored = await backend.load();

    await importLegacyTeams(storage, backend);
    assert.deepEqual(snapshot(storage), cleaned);
    assert.equal(backend.writes, 1);
    assert.deepEqual(await backend.load(), stored);

    await importLegacyTeams(storage, backend);
    assert.deepEqual(snapshot(storage), cleaned);
    assert.equal(backend.writes, 1);
  }
});

test('an account record that cannot be read is skipped and left byte-identical', async () => {
  const unreadable = {
    'proj:broken': '{broken',
    'proj:list': JSON.stringify([a]),
    'proj:base': JSON.stringify({ base: [{ ...a, members: [] }], local: [] }),
    'proj:local': JSON.stringify({ base: [], local: [{ ...c, members: [] }] }),
  };
  const skipped = Object.fromEntries(
    Object.entries(unreadable).map(([owner, raw]) => [recordKey(owner), raw])
  );
  const storage = fakeStorage({ ...legacy(), ...skipped });
  const backend = memoryBackend();
  await importLegacyTeams(storage, backend);
  assert.deepEqual(snapshot(storage), { ...cleaned, ...skipped });
  assert.deepEqual(ids(await backend.load()), ['a', 'b']);
  for (const owner of Object.keys(unreadable)) {
    assert.equal(await backend.base(owner), null);
    assert.deepEqual(await backend.switchOwner('x', owner), []);
  }
});

test('the active account keeps its base when only its redundant local copy is unreadable', async () => {
  const storage = fakeStorage({
    [ownerKey]: 'proj:me',
    [recordKey('proj:me')]: JSON.stringify({
      base: [a],
      local: 'garbage',
      setsLocal: [],
    }),
  });
  const backend = memoryBackend();
  await importLegacyTeams(storage, backend);
  assert.deepEqual(
    await backend.base('proj:me'),
    await digestTeams(parseSavedTeams([a]))
  );
  assert.deepEqual(snapshot(storage), {
    [ownerKey]: 'proj:me',
    [recordKey('proj:me')]: JSON.stringify({ setsLocal: [] }),
  });
});

test('an empty base stays distinct from no base, and an interrupted switch stashes every account', async () => {
  const storage = fakeStorage({
    [legacyTeamsKey]: JSON.stringify([b]),
    [ownerKey]: 'switching:proj:me:proj:other',
    [recordKey('proj:me')]: JSON.stringify({ base: [], local: [a] }),
    [recordKey('proj:other')]: JSON.stringify({ base: null, local: [c] }),
  });
  const backend = memoryBackend();
  await importLegacyTeams(storage, backend);
  assert.equal(storage.getItem(ownerKey), 'switching:proj:me:proj:other');
  assert.deepEqual(ids(await backend.load()), ['b']);
  assert.deepEqual(await backend.base('proj:me'), []);
  assert.equal(await backend.base('proj:other'), null);
  assert.deepEqual(ids(await backend.switchOwner('x', 'proj:me')), ['a']);
  assert.deepEqual(ids(await backend.switchOwner('y', 'proj:other')), ['c']);
});

test('a fresh install records the migration and later launches skip it', async () => {
  const storage = fakeStorage({});
  const backend = memoryBackend();
  await importLegacyTeams(storage, backend);
  assert.equal(await backend.migrated(), true);
  assert.deepEqual(await backend.load(), []);
  assert.equal(backend.writes, 1);
  await importLegacyTeams(storage, backend);
  assert.equal(backend.writes, 1);
  assert.deepEqual(snapshot(storage), {});
});
