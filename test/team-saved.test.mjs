import assert from 'node:assert/strict';
import test from 'node:test';
import {
  moveSavedTeamToWishlist,
  useWishlistedTeam,
  removeSavedTeam,
  orderedSaved,
  reorderSaved,
  setTeamFavorite,
  setCurrentTeam,
  favoriteTeams,
  recordSummary,
  applyGameResults,
  forgetRecordedCopy,
  rememberRecordedCopies,
  shortcutTeam,
  sortByRecency,
  sortByWinRate,
  currentFirst,
} from '../src/lib/team-collections.ts';
import { createTeamStore, SavedTeamError } from '../src/lib/team-store.ts';
import { memoryBackend } from './fixtures/memory-backend.mjs';
import { assertUnchanged, mark, snapshot, storage } from './fixtures/teams.mjs';
import { saveTeam } from '../src/lib/workbench.ts';
import { canonicalSnapshot } from '../src/lib/team-history.ts';
import { pokemonId } from '../src/lib/pokemon-names.ts';

const wish = (id, roster) => ({
  ...snapshot(id, id, roster),
  collection: 'wishlist',
});
const teamBaseline = (team) =>
  canonicalSnapshot({ name: team.name, members: team.members });

test('Saved lists every non-Wishlist team, reorders and deletes', async () => {
  const s = await storage([
    snapshot('a'),
    { ...snapshot('b'), collection: 'saved' },
    wish('w'),
  ]);
  const ids = () => orderedSaved(s.teams(), 'doubles').map((x) => x.id);
  const all = ids();
  assert.deepEqual([...all].sort(), ['a', 'b']);
  const reversed = [...all].reverse();
  await reorderSaved(s, reversed, all, 'doubles');
  assert.deepEqual(ids(), reversed);
  await assert.rejects(reorderSaved(s, all, all, 'doubles'), /Saved changed/);
  assert.equal(
    (await removeSavedTeam(s, 'a')).some((x) => x.id === 'a'),
    false
  );
  await assert.rejects(
    removeSavedTeam(s, 'w'),
    (error) =>
      error instanceof SavedTeamError &&
      /no longer in Saved/.test(error.message)
  );
});

test('Win/loss record survives a Wishlist round trip and invalid records are rejected', async () => {
  const record = { wins: 3, losses: 1 };
  const team = { ...snapshot('rec'), record };
  const s = await storage([team]);
  await moveSavedTeamToWishlist(s, team.id, teamBaseline(team));
  assert.deepEqual(s.teams()[0].record, record);
  assert.deepEqual((await useWishlistedTeam(s, team.id)).record, record);
  for (const bad of [
    { wins: -1, losses: 0 },
    { wins: 1.5, losses: 0 },
    { wins: 0, losses: 10000 },
  ])
    await assert.rejects(
      createTeamStore(memoryBackend([{ ...team, record: bad }])).load(),
      /could not be read/
    );
});

test('favorite is a flag on current and Saved-only teams', async () => {
  const s = await storage([
    snapshot('a'),
    { ...snapshot('b'), collection: 'saved' },
    wish('w'),
  ]);
  const starred = await setTeamFavorite(s, 'a', true);
  assert.equal(starred.favorite, true);
  assert.equal(starred.collection, undefined);
  assert.equal(
    Object.hasOwn(await setTeamFavorite(s, 'a', false), 'favorite'),
    false
  );
  const before = mark(s);
  for (const id of ['w', 'missing'])
    await assert.rejects(
      setTeamFavorite(s, id, true),
      (error) => error instanceof SavedTeamError
    );
  assertUnchanged(s, before);
  await setTeamFavorite(s, 'a', true);
  await setTeamFavorite(s, 'b', true);
  const a = s.teams().find((team) => team.id === 'a');
  await moveSavedTeamToWishlist(s, 'a', teamBaseline(a));
  assert.equal((await useWishlistedTeam(s, 'a')).favorite, true);
  assert.deepEqual(
    favoriteTeams(s.teams(), 'doubles')
      .map((team) => team.id)
      .sort(),
    ['a', 'b']
  );
  assert.deepEqual(
    orderedSaved(s.teams(), 'doubles')
      .map((team) => team.id)
      .sort(),
    ['a', 'b']
  );
});
test('Record summary adds a rounded win rate once a game is logged', () => {
  assert.deepEqual(recordSummary({ wins: 3, losses: 1 }), {
    text: '3W – 1L · 75%',
    label: '3 wins, 1 loss, 75% win rate',
    rate: 75,
  });
  assert.equal(recordSummary({ wins: 2, losses: 1 }).text, '2W – 1L · 67%');
  assert.deepEqual(recordSummary({ wins: 0, losses: 0 }), {
    text: '0W – 0L',
    label: '0 wins, 0 losses',
    rate: null,
  });
});

test('Shortcut results add to saved records once and name the current team', async () => {
  const rain = { ...snapshot('a', 'Rain'), record: { wins: 9998, losses: 1 } };
  const s = await storage([rain, snapshot('b', 'Sun')]);
  const record = (id) => s.teams().find((team) => team.id === id).record;
  assert.equal(
    await applyGameResults(s, [
      { teamId: 'a', wins: 3, losses: 2 },
      { teamId: 'gone', wins: 1, losses: 0 },
    ]),
    true
  );
  assert.deepEqual(record('a'), { wins: 9999, losses: 3 });
  assert.equal(record('b'), undefined);
  assert.equal(s.backend.writes, 1);
  assert.equal(
    await applyGameResults(s, [{ teamId: 'gone', wins: 1, losses: 0 }]),
    false
  );
  assert.equal(s.backend.writes, 1);
  assert.equal(shortcutTeam(s, 'doubles').id, 'b');
  await setCurrentTeam(s, 'a', true);
  await reorderSaved(s, ['b', 'a'], ['a', 'b'], 'doubles');
  assert.deepEqual(shortcutTeam(s, 'doubles'), {
    id: 'a',
    name: 'Rain',
    format: 'doubles',
    wins: 9999,
    losses: 3,
  });
  assert.equal(shortcutTeam(await storage(), 'doubles'), null);
});

test('A saved team remembers which recorded copy each Pokémon matched', async () => {
  const s = await storage([snapshot('a')]);
  const { members } = s.teams()[0];
  const sets = members.map((member) => ({
    id: pokemonId(member.pokemon),
    member,
  }));
  sets.push({ id: 'weavilecopy2', member: { ...members[0], item: 'Other' } });
  const copies = () => s.teams()[0].recordedCopies;
  assert.equal(await rememberRecordedCopies(s, 'a', sets), true);
  assert.deepEqual(
    copies(),
    Object.fromEntries(sets.slice(0, 6).map(({ id }) => [id, id]))
  );
  const writes = s.backend.writes;
  assert.equal(await rememberRecordedCopies(s, 'a', sets), false);
  assert.equal(s.backend.writes, writes);
  const edit = async (index, change) => {
    const team = s.teams()[0];
    await saveTeam(s, {
      ...team,
      members: team.members.map((member, at) =>
        at === index ? { ...member, ...change } : member
      ),
    });
    return rememberRecordedCopies(s, 'a', sets);
  };
  assert.equal(await edit(0, { item: 'Other' }), false);
  assert.equal(copies().weavile, 'weavile');
  assert.equal(
    await rememberRecordedCopies(s, 'a', sets, { weavile: 'weavilecopy2' }),
    true
  );
  assert.equal(copies().weavile, 'weavilecopy2');
  assert.equal(await rememberRecordedCopies(s, 'a', sets), false);
  assert.equal(copies().weavile, 'weavilecopy2');
  const withoutCopy = [
    { id: 'weavile', member: s.teams()[0].members[0] },
    ...sets.slice(1, 6),
  ];
  assert.equal(await rememberRecordedCopies(s, 'a', withoutCopy), true);
  assert.equal(copies().weavile, 'weavile');
  assert.equal(await edit(1, { pokemon: 'Ditto' }), true);
  assert.equal(copies()[sets[1].id], undefined);
  assert.equal(copies().ditto, undefined);
  const before = mark(s);
  assert.equal(await rememberRecordedCopies(s, 'gone', sets), false);
  assertUnchanged(s, before);
});

test('A saved team remembers the chosen copy when several hold its set', async () => {
  const s = await storage([snapshot('a')]);
  const { members } = s.teams()[0];
  const sets = members.map((member) => ({
    id: pokemonId(member.pokemon),
    member,
  }));
  sets.push({ id: 'weavilecopy2', member: members[0] });
  const copies = () => s.teams()[0].recordedCopies;
  await rememberRecordedCopies(s, 'a', sets);
  assert.equal(copies().weavile, 'weavile');
  assert.equal(
    await rememberRecordedCopies(s, 'a', sets, { weavile: 'weavilecopy2' }),
    true
  );
  assert.equal(copies().weavile, 'weavilecopy2');
  assert.equal(await rememberRecordedCopies(s, 'a', sets), false);
  assert.equal(copies().weavile, 'weavilecopy2');
});

test('Removing a recorded copy makes every team forget it', async () => {
  const s = await storage([snapshot('a'), snapshot('b')]);
  const team = (id) => s.teams().find((entry) => entry.id === id);
  const { members } = team('a');
  const sets = members.map((member) => ({
    id: pokemonId(member.pokemon),
    member,
  }));
  const other = {
    id: 'weavilecopy2',
    member: { ...members[0], item: 'Other' },
  };
  await rememberRecordedCopies(s, 'a', [...sets, other], {
    weavile: 'weavilecopy2',
  });
  await rememberRecordedCopies(s, 'b', [...sets, other]);
  assert.equal(await forgetRecordedCopy(s, 'weavilecopy2'), true);
  assert.equal(team('a').recordedCopies.weavile, undefined);
  assert.equal(Object.keys(team('a').recordedCopies).length, 5);
  assert.equal(team('b').recordedCopies.weavile, 'weavile');
  const writes = s.backend.writes;
  assert.equal(await forgetRecordedCopy(s, 'weavilecopy2'), false);
  assert.equal(s.backend.writes, writes);
  await rememberRecordedCopies(s, 'a', [...sets, other]);
  assert.equal(team('a').recordedCopies.weavile, 'weavile');
});

test('Win rate sort ranks by rate, then games, and leaves unplayed teams last in manual order', () => {
  const teams = [
    snapshot('a'),
    { ...snapshot('b'), record: { wins: 1, losses: 1 } },
    { ...snapshot('c'), record: { wins: 3, losses: 1 } },
    { ...snapshot('d'), record: { wins: 2, losses: 2 } },
    { ...snapshot('e'), record: { wins: 0, losses: 0 } },
  ];
  assert.deepEqual(
    sortByWinRate(teams).map(({ id }) => id),
    ['c', 'd', 'b', 'a', 'e']
  );
  assert.deepEqual(
    teams.map(({ id }) => id),
    ['a', 'b', 'c', 'd', 'e']
  );
});

test('A newly saved team goes to the top of a manually ordered Saved list', async () => {
  const s = await storage([snapshot('a'), snapshot('b')]);
  const before = orderedSaved(s.teams(), 'doubles').map(({ id }) => id);
  await reorderSaved(s, before.toReversed(), before, 'doubles');
  await saveTeam(s, snapshot('c'));
  assert.deepEqual(
    orderedSaved(s.teams(), 'doubles').map(({ id }) => id),
    ['c', ...before.toReversed()]
  );
});

test('Recency sort follows when teams were saved, not manual order or edits', async () => {
  const s = await storage([snapshot('a'), snapshot('b'), wish('w')]);
  const saved = () => orderedSaved(s.teams(), 'doubles');
  const ids = (teams) => teams.map(({ id }) => id);
  await reorderSaved(s, ['a', 'b'], ids(saved()), 'doubles');
  await saveTeam(s, {
    ...s.teams().find(({ id }) => id === 'a'),
    name: 'Renamed',
  });
  await useWishlistedTeam(s, 'w');
  assert.deepEqual(ids(sortByRecency(saved(), ids(s.teams()))), [
    'w',
    'b',
    'a',
  ]);
  assert.deepEqual(ids(saved()), ['w', 'a', 'b']);
});

test('Current team stays first and returns to its manual slot', async () => {
  const s = await storage([
    { ...snapshot('a'), record: { wins: 3, losses: 1 } },
    { ...snapshot('b'), record: { wins: 1, losses: 1 } },
    snapshot('c'),
    { ...snapshot('d'), record: { wins: 2, losses: 2 } },
    { ...snapshot('e'), record: { wins: 4, losses: 0 } },
    wish('w'),
  ]);
  const ids = () => orderedSaved(s.teams(), 'doubles').map(({ id }) => id);
  const current = () =>
    s
      .teams()
      .filter((team) => team.current)
      .map(({ id }) => id);
  await reorderSaved(s, ['a', 'd', 'b', 'c', 'e'], ids(), 'doubles');

  await setCurrentTeam(s, 'c', true);
  assert.deepEqual(ids(), ['c', 'a', 'd', 'b', 'e']);

  await setCurrentTeam(s, 'b', true);
  assert.deepEqual(ids(), ['b', 'a', 'd', 'c', 'e']);
  assert.deepEqual(current(), ['b']);

  await saveTeam(s, snapshot('n'));
  assert.deepEqual(ids(), ['b', 'n', 'a', 'd', 'c', 'e']);

  await reorderSaved(s, ['n', 'b', 'a', 'd', 'c', 'e'], ids(), 'doubles');
  assert.deepEqual(ids(), ['b', 'n', 'a', 'd', 'c', 'e']);
  assert.deepEqual(
    currentFirst(sortByWinRate(orderedSaved(s.teams(), 'doubles'))).map(
      ({ id }) => id
    ),
    ['b', 'e', 'a', 'd', 'n', 'c']
  );

  await setCurrentTeam(s, 'b', false);
  assert.deepEqual(ids(), ['n', 'b', 'a', 'd', 'c', 'e']);
  assert.deepEqual(current(), []);

  const writes = s.backend.writes;
  await setCurrentTeam(s, 'c', false);
  assert.equal(s.backend.writes, writes);

  for (const id of ['missing', 'w'])
    await assert.rejects(setCurrentTeam(s, id, true), SavedTeamError);
});

test('Starring or renaming a saved team keeps its place', async () => {
  const s = await storage([snapshot('a'), snapshot('b'), snapshot('c')]);
  const ids = () => orderedSaved(s.teams(), 'doubles').map(({ id }) => id);
  const before = ids();
  await setTeamFavorite(s, 'b', true);
  await saveTeam(s, {
    ...s.teams().find(({ id }) => id === 'a'),
    name: 'Renamed',
  });
  assert.deepEqual(ids(), before);
});

test('Moving the current team to Wishlist clears the marker', async () => {
  const s = await storage([snapshot('a'), snapshot('b')]);
  await setCurrentTeam(s, 'a', true);
  const a = s.teams().find(({ id }) => id === 'a');
  const moved = await moveSavedTeamToWishlist(s, 'a', teamBaseline(a));
  assert.equal(Object.hasOwn(moved, 'current'), false);
  assert.equal(shortcutTeam(s, 'doubles').id, 'b');
});

test('Loading saved teams rewrites a Mega-only ability once', async () => {
  const team = snapshot('a');
  const mega = (slot) => ({
    ...slot,
    pokemon: 'Gengar-Mega',
    item: 'Gengarite',
    ability: 'Shadow Tag',
  });
  team.members[0] = mega(team.members[0]);
  team.original.members[0] = mega(team.original.members[0]);
  const backend = memoryBackend([team]);
  const store = createTeamStore(backend);
  await store.load();
  const [saved] = store.teams();
  assert.equal(saved.members[0].ability, 'Cursed Body');
  assert.equal(saved.original.members[0].ability, 'Cursed Body');
  assert.equal(backend.writes, 1);
  await createTeamStore(backend).load();
  assert.equal(backend.writes, 1);
});
