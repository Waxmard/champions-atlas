import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveCatalogTeam,
  isSavedTeam,
  addCatalogToWishlist,
  addPokepasteToWishlist,
  useCatalogTeam,
  moveSavedTeamToWishlist,
  useWishlistedTeam,
  removeWishlistedTeam,
  orderedWishlist,
  wishlistedCatalogEntries,
  orderedSaved,
  reorderSaved,
  setCurrentTeam,
  shortcutTeam,
  liveSavedTeam,
  savedOpenTeam,
  savedOpenTeamKey,
  savedTeamHeading,
} from '../src/lib/team-collections.ts';
import {
  createTeamStore,
  memoryBackend,
  SavedTeamError,
} from '../src/lib/team-store.ts';
import {
  newSavedTeam,
  parseSavedTeams,
  saveTeam,
} from '../src/lib/workbench.ts';
import { canonicalSnapshot } from '../src/lib/team-history.ts';

const species = [
  'Weavile',
  'Rotom-Wash',
  'Amoonguss',
  'Incineroar',
  'Landorus-Therian',
  'Flutter Mane',
];
const catalogTeam = (id, name = id, roster = species) => ({
  id,
  name,
  sheetIds: [],
  creator: '',
  regulation: 'M-C',
  publishedAt: '',
  pasteUrl: '',
  replicaCode: null,
  replicaStatus: '',
  reports: [],
  paste: null,
  pasteNotes: null,
  members: roster.map((pokemon) => ({
    pokemon,
    item: null,
    ability: null,
    moves: [],
    nature: null,
    spread: null,
  })),
});
const snapshot = (id, name = id, roster = species) => ({
  ...newSavedTeam(catalogTeam(id, name, roster)),
  id,
});
const storage = async (teams = []) => {
  const backend = memoryBackend(teams);
  const store = createTeamStore(backend);
  await store.load();
  backend.writes = 0;
  return Object.assign(store, { backend });
};
const failing = async (teams) => {
  const store = await storage(teams);
  store.backend.fail = true;
  return store;
};
const mark = (s) => ({
  teams: structuredClone(s.teams()),
  writes: s.backend.writes,
});
const assertUnchanged = (s, before) => {
  assert.deepEqual(s.teams(), before.teams);
  assert.equal(s.backend.writes, before.writes);
};
const backendFailure = (error) =>
  error instanceof Error && /Quota exceeded/.test(error.message);
const limitFailure = (error) =>
  error instanceof SavedTeamError && /2,000 saved teams/.test(error.message);
const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const pasteUrl = 'https://pokepast.es/abcdef1234567890';
const payload = {
  url: pasteUrl,
  title: 'Poképaste team',
  paste: species
    .map(
      (p, i) =>
        `${i ? p : `Ace (${p})`} @ Item\nAbility: Ability\nEVs: 252 HP / 252 Atk / 4 Spe\nAdamant Nature\nShiny: Yes\n- One\n- Two\n- Three\n- Four`
    )
    .join('\n\n'),
};

test('catalog resolution uses original IDs or unique canonical paste URLs without changing snapshots', () => {
  const current = { ...catalogTeam('current'), pasteUrl };
  const vrUrl = 'https://www.vrpastes.com/AbC12345';
  const vrTeam = { ...catalogTeam('vr'), pasteUrl: vrUrl };
  const saved = snapshot('obsolete');
  saved.name = 'Edited name';
  saved.members[0].item = 'Edited item';
  saved.original.pasteUrl = pasteUrl;
  const cat = [current, vrTeam];
  const before = structuredClone({ saved, cat });
  assert.equal(resolveCatalogTeam(saved.original, cat), current);
  assert.equal(
    resolveCatalogTeam({ id: 'current', pasteUrl: vrUrl }, cat),
    current
  );
  assert.equal(resolveCatalogTeam({ pasteUrl: vrUrl }, cat), vrTeam);
  assert.equal(resolveCatalogTeam({ id: '', pasteUrl: vrUrl }, cat), vrTeam);
  assert.deepEqual({ saved, cat }, before);
});

test('catalog resolution rejects missing, malformed, unmatched, and ambiguous URLs', () => {
  const current = { ...catalogTeam('current'), pasteUrl };
  const duplicate = { ...catalogTeam('duplicate'), pasteUrl };
  const badUrl = 'https://pokepast.es/abcdef1234567890?source=other';
  const cat = [
    current,
    duplicate,
    { ...catalogTeam('m'), pasteUrl: badUrl },
    catalogTeam(''),
  ];
  const before = structuredClone(cat);
  for (const q of [
    {},
    { id: '', pasteUrl: '' },
    { pasteUrl: badUrl },
    { pasteUrl: 'https://pokepast.es/1111111111111111' },
    { id: 'obsolete', pasteUrl },
  ])
    assert.equal(resolveCatalogTeam(q, cat), undefined);
  assert.equal(resolveCatalogTeam({ id: 'current', pasteUrl }, cat), current);
  assert.deepEqual(cat, before);
});

test('my-teams, saved and absent collections all read as Saved; Wishlist is excluded', async () => {
  const legacy = snapshot('legacy');
  delete legacy.collection;
  const backend = memoryBackend([legacy]);
  const s = createTeamStore(backend);
  await s.load();
  assert.equal(s.teams()[0].collection, undefined);
  assert.equal(backend.writes, 0);
  const list = parseSavedTeams([
    snapshot('a'),
    { ...snapshot('w'), collection: 'wishlist' },
    { ...snapshot('f'), collection: 'saved' },
    { ...snapshot('b'), collection: 'my-teams' },
  ]);
  assert.deepEqual(
    list.filter(isSavedTeam).map((x) => x.id),
    ['a', 'f', 'b']
  );
  assert.equal(isSavedTeam(list[1]), false);
});

test('Wishlist deduplicates catalog IDs and promotion preserves the exact saved snapshot', async () => {
  const s = await storage();
  const first = await addCatalogToWishlist(s, catalogTeam('source'));
  const writes = s.backend.writes;
  assert.equal(
    (await addCatalogToWishlist(s, catalogTeam('source'))).id,
    first.id
  );
  assert.equal(s.backend.writes, writes);
  const other = await addCatalogToWishlist(s, catalogTeam('other'));
  const changed = {
    ...first,
    name: 'Edited',
    members: first.members.map((m, i) => (i ? m : { ...m, set: 'raw set' })),
    sources: [
      { name: 'Source', pasteUrl: 'https://pokepast.es/abcdef1234567890' },
    ],
  };
  await saveTeam(s, changed);
  const before = s.teams().find((x) => x.id === first.id);
  const promoted = await useWishlistedTeam(s, first.id);
  assert.deepEqual(orderedWishlist(s.teams(), 'doubles'), [other]);
  assert.equal(promoted.collection, undefined);
  assert.equal(promoted.id, first.id);
  assert.deepEqual(promoted.original, before.original);
  assert.deepEqual(promoted.members, before.members);
  assert.deepEqual(promoted.sources, before.sources);
  assert.equal((await useWishlistedTeam(s, first.id)).name, 'Edited');
  assert.equal(s.teams().find((x) => x.id === other.id).collection, 'wishlist');
  await assert.rejects(
    removeWishlistedTeam(s, first.id),
    /no longer in Wishlist/
  );
});

test('a shared video is added once to a new or existing catalog bookmark', async () => {
  const s = await storage();
  const video = {
    event: 'Chan video',
    rank: '',
    sourceUrl: 'https://www.youtube.com/watch?v=rukTvl7e3nY',
  };
  const plain = await addCatalogToWishlist(s, catalogTeam('source'));
  const added = await addCatalogToWishlist(s, catalogTeam('source'), video);
  assert.equal(added.id, plain.id);
  assert.deepEqual(s.teams()[0].original.reports, [video]);
  const writes = s.backend.writes;
  await addCatalogToWishlist(s, catalogTeam('source'), {
    ...video,
    sourceUrl: 'https://youtu.be/rukTvl7e3nY',
  });
  assert.equal(s.backend.writes, writes);
  const fresh = await addCatalogToWishlist(s, catalogTeam('other'), video);
  assert.deepEqual(fresh.original.reports, [video]);
});

test('catalog Use promotes bookmarks and preserves independent repeated copies', async () => {
  const s = await storage();
  const bookmark = await addCatalogToWishlist(s, catalogTeam('catalog'));
  assert.equal(
    (await useCatalogTeam(s, catalogTeam('catalog'))).id,
    bookmark.id
  );
  const first = await useCatalogTeam(s, catalogTeam('unbookmarked'));
  const second = await useCatalogTeam(s, catalogTeam('unbookmarked'));
  assert.notEqual(first.id, second.id);
  await assert.rejects(useWishlistedTeam(s, 'absent'), /no longer saved/);
  await assert.rejects(
    removeWishlistedTeam(s, bookmark.id),
    /no longer in Wishlist/
  );
  const result = await removeWishlistedTeam(s, 'absent');
  assert.equal(result.length, 3);
  assert.equal((await removeWishlistedTeam(s, 'absent')).length, result.length);
});

test('collection changes preserve the catalog team and its saved original', async () => {
  const s = await storage();
  const source = {
    ...catalogTeam('catalog', 'Original name'),
    creator: 'Original creator',
    pasteUrl,
  };
  const baseline = structuredClone(source);
  const assertOriginal = () => {
    assert.deepEqual(source, baseline);
    assert.deepEqual(s.teams()[0].original, baseline);
  };

  const bookmark = await addCatalogToWishlist(s, source);
  assertOriginal();
  const promoted = await useCatalogTeam(s, source);
  assert.equal(promoted.id, bookmark.id);
  assertOriginal();

  await saveTeam(s, {
    ...promoted,
    name: 'Edited name',
    members: promoted.members.map((member, index) =>
      index ? member : { ...member, item: 'Edited item' }
    ),
  });
  const edited = s.teams()[0];
  assert.equal(edited.name, 'Edited name');
  assert.equal(edited.members[0].item, 'Edited item');
  assertOriginal();

  const beforeMove = mark(s);
  await assert.rejects(
    moveSavedTeamToWishlist(
      s,
      edited.id,
      canonicalSnapshot({ name: edited.name, members: edited.members })
    ),
    (error) =>
      error instanceof SavedTeamError &&
      /only holds original teams/.test(error.message)
  );
  assertUnchanged(s, beforeMove);
  assertOriginal();
  assert.equal(wishlistedCatalogEntries(s.teams(), source).length, 0);
  const fresh = await useCatalogTeam(s, source);
  assert.notEqual(fresh.id, edited.id);
  assert.deepEqual(fresh.members, fresh.original.members);
  assert.deepEqual(source, baseline);
});

test('invalid collection, backend failure, and capacity preserve existing data', async () => {
  const backend = memoryBackend([{ ...snapshot('bad'), collection: 'lost' }]);
  const invalid = createTeamStore(backend);
  await assert.rejects(invalid.load());
  assert.throws(() => invalid.teams());
  await assert.rejects(addCatalogToWishlist(invalid, catalogTeam('x')));
  assert.equal(backend.writes, 0);
  const quota = await failing([]);
  await assert.rejects(
    addCatalogToWishlist(quota, catalogTeam('x')),
    backendFailure
  );
  assert.deepEqual(quota.teams(), []);
  const full = await storage(many(2000, (i) => snapshot(String(i))));
  await assert.rejects(
    addCatalogToWishlist(full, catalogTeam('x')),
    limitFailure
  );
  assert.equal(full.teams().length, 2000);
  assert.equal(full.backend.writes, 0);
});

const wish = (id, roster) => ({
  ...snapshot(id, id, roster),
  collection: 'wishlist',
});

const teamBaseline = (team) =>
  canonicalSnapshot({ name: team.name, members: team.members });

test('moving a renamed team to Wishlist and back keeps its saved record and latest sources', async () => {
  const initial = snapshot('team', 'Original name');
  const edited = {
    ...initial,
    name: 'Edited name',
    original: { ...initial.original, pasteUrl },
    sources: [{ name: 'Original source', pasteUrl }],
  };
  const s = await storage([edited]);
  const baseline = teamBaseline(s.teams()[0]);
  await saveTeam(s, {
    ...s.teams()[0],
    sources: [{ name: 'Updated source', pasteUrl, note: 'Keep this note' }],
  });
  const latest = s.teams()[0];
  const moved = await moveSavedTeamToWishlist(s, edited.id, baseline);
  assert.deepEqual(moved, { ...latest, collection: 'wishlist' });
  assert.deepEqual(s.teams(), [moved]);
  const promoted = await useWishlistedTeam(s, edited.id);
  assert.deepEqual(promoted, latest);
  assert.deepEqual(s.teams(), [promoted]);
});

test('moving rejects missing, already moved, renamed, and edited live teams without writing', async () => {
  const initial = snapshot('team');
  const baseline = teamBaseline((await storage([initial])).teams()[0]);
  const editedMembers = initial.members.map((m, i) =>
    i ? m : { ...m, item: 'Changed elsewhere' }
  );
  const cases = [
    { id: 'missing', team: initial },
    { id: initial.id, team: { ...initial, collection: 'wishlist' } },
    { id: initial.id, team: { ...initial, name: 'Changed elsewhere' } },
    { id: initial.id, team: { ...initial, members: editedMembers } },
  ];
  for (const { id, team } of cases) {
    const s = await storage([team]);
    const before = mark(s);
    await assert.rejects(
      moveSavedTeamToWishlist(s, id, baseline),
      (error) =>
        error instanceof SavedTeamError &&
        /changed elsewhere/.test(error.message)
    );
    assertUnchanged(s, before);
    assert.equal(s.backend.writes, 0);
  }
});

test('moving rejects Wishlist copies by original ID or nonempty source URL without merging edits', async () => {
  const initial = snapshot('team');
  const target = { ...initial, original: { ...initial.original, pasteUrl } };
  const byId = {
    ...wish('by-id'),
    original: { ...wish('by-id').original, id: target.original.id },
  };
  const byUrl = {
    ...wish('by-url'),
    original: { ...wish('by-url').original, pasteUrl },
  };
  for (const duplicate of [byId, byUrl]) {
    const s = await storage([target, duplicate]);
    const before = mark(s);
    const baseline = teamBaseline(s.teams()[0]);
    await assert.rejects(
      moveSavedTeamToWishlist(s, target.id, baseline),
      (error) =>
        error instanceof SavedTeamError &&
        /already in Wishlist/.test(error.message)
    );
    assertUnchanged(s, before);
    assert.equal(s.backend.writes, 0);
  }
  const unrelated = wish('unrelated');
  const inUseCopy = { ...snapshot('copy'), original: initial.original };
  const s = await storage([initial, unrelated, inUseCopy]);
  const before = s.teams();
  const moved = await moveSavedTeamToWishlist(
    s,
    initial.id,
    teamBaseline(before[0])
  );
  assert.deepEqual(moved, { ...before[0], collection: 'wishlist' });
  assert.deepEqual(s.teams().slice(0, 2), [before[1], before[2]]);
});

test('moving at the record limit succeeds and backend failures keep the list', async () => {
  const teams = many(2000, (index) => snapshot(`team-${index}`));
  const s = await storage(teams);
  const original = s.teams()[0];
  const moved = await moveSavedTeamToWishlist(
    s,
    original.id,
    teamBaseline(original)
  );
  assert.deepEqual(moved, { ...original, collection: 'wishlist' });
  assert.equal(s.teams().length, 2000);
  assert.deepEqual(await useWishlistedTeam(s, original.id), original);
  assert.equal(s.teams().length, 2000);

  const quota = await failing([teams[0]]);
  const before = mark(quota);
  await assert.rejects(
    moveSavedTeamToWishlist(quota, original.id, teamBaseline(original)),
    backendFailure
  );
  assertUnchanged(quota, before);
});

test('bookmarking leaves existing Saved copies untouched and stays idempotent', async () => {
  const s = await storage();
  const copy = await useCatalogTeam(s, catalogTeam('source'));
  const copyBefore = JSON.stringify(s.teams().find((x) => x.id === copy.id));
  const bookmark = await addCatalogToWishlist(s, catalogTeam('source'));
  assert.notEqual(bookmark.id, copy.id);
  assert.equal(bookmark.collection, 'wishlist');
  const afterAdd = mark(s);
  assert.equal(
    (await addCatalogToWishlist(s, catalogTeam('source'))).id,
    bookmark.id
  );
  assertUnchanged(s, afterAdd);
  const saved = s.teams();
  assert.equal(saved.length, 2);
  assert.equal(JSON.stringify(saved.find((x) => x.id === copy.id)), copyBefore);
  assert.equal(saved.find((x) => x.id === copy.id).collection, undefined);
});

test('removing a bookmark deletes only it with one write; absent IDs write nothing', async () => {
  const s = await storage([snapshot('keep'), wish('w1'), wish('w2')]);
  assert.deepEqual(
    (await removeWishlistedTeam(s, 'w1')).map((x) => x.id),
    ['keep', 'w2']
  );
  assert.equal(s.backend.writes, 1);
  assert.deepEqual(
    s.teams().map((x) => x.id),
    ['keep', 'w2']
  );
  assert.deepEqual(
    (await removeWishlistedTeam(s, 'w1')).map((x) => x.id),
    ['keep', 'w2']
  );
  assert.equal(s.backend.writes, 1);
});

test('backend failure during promotion or removal leaves the list unchanged', async () => {
  const s = await failing([snapshot('keep'), wish('w1')]);
  const before = mark(s);
  await assert.rejects(useWishlistedTeam(s, 'w1'), backendFailure);
  await assert.rejects(useCatalogTeam(s, catalogTeam('w1')), backendFailure);
  await assert.rejects(removeWishlistedTeam(s, 'w1'), backendFailure);
  assertUnchanged(s, before);
  assert.equal(s.teams()[1].collection, 'wishlist');
});

test('Poképaste import saves a custom Wishlist record', async () => {
  const s = await storage();
  const saved = await addPokepasteToWishlist(s, payload, 'M-C', [], 'doubles');
  assert.equal(saved.collection, 'wishlist');
  assert.equal(saved.origin, 'custom');
  assert.equal(saved.original.pasteUrl, pasteUrl);
  assert.equal(saved.original.regulation, 'M-C');
  assert.deepEqual(saved.sources, [{ name: payload.title, pasteUrl }]);
  assert.match(saved.original.paste, /^Ace \(Weavile\) @ Item/m);
  assert.match(saved.original.paste, /^Shiny: Yes$/m);
  assert.equal(saved.members[0].spread, '32 HP / 32 Atk / 1 Spe');
  assert.deepEqual(s.teams(), [saved]);
  assert.equal(s.backend.writes, 1);
});

test('Poképaste import from a video keeps the report for its heading', async () => {
  const report = {
    event: 'Glenko Gaming video',
    rank: '',
    sourceUrl: 'https://www.youtube.com/watch?v=rukTvl7e3nY',
    videoTitle: 'My video',
  };
  const saved = await addPokepasteToWishlist(
    await storage(),
    { ...payload, title: "Glenko Gaming's Weavile Team", report },
    'M-C',
    [],
    'doubles'
  );
  assert.deepEqual(saved.original.reports, [report]);
  assert.deepEqual(savedTeamHeading(saved), {
    title: 'Glenko Gaming',
    context: 'My video',
  });
  const plain = await addPokepasteToWishlist(
    await storage(),
    payload,
    'M-C',
    [],
    'doubles'
  );
  assert.deepEqual(savedTeamHeading(plain), {
    title: payload.title,
    context: '',
  });
});

test('duplicate Poképaste import re-reads and preserves edited Wishlist records', async () => {
  const s = await storage();
  const original = await addPokepasteToWishlist(
    s,
    payload,
    'M-C',
    [],
    'doubles'
  );
  const edited = {
    ...original,
    name: 'Edited name',
    members: original.members.map((member, i) =>
      i ? member : { ...member, item: 'Edited item' }
    ),
    sources: [{ ...original.sources[0], note: 'Retained source note' }],
  };
  await saveTeam(s, edited);
  const before = mark(s);
  const result = await addPokepasteToWishlist(
    s,
    { ...payload, title: 'Different title', paste: 'not a team' },
    'M-A',
    [],
    'doubles'
  );
  assert.deepEqual(result, s.teams()[0]);
  assert.equal(result.id, original.id);
  assert.equal(result.name, 'Edited name');
  assert.equal(result.members[0].item, 'Edited item');
  assert.equal(result.sources[0].note, 'Retained source note');
  assertUnchanged(s, before);
  const ambiguousCatalog = [
    { ...catalogTeam('first'), pasteUrl },
    { ...catalogTeam('second'), pasteUrl },
  ];
  assert.deepEqual(
    await addPokepasteToWishlist(
      s,
      payload,
      'M-C',
      ambiguousCatalog,
      'doubles'
    ),
    result
  );
  assertUnchanged(s, before);
});

test('Poképaste catalog matches keep the catalog snapshot and My teams copy independent', async () => {
  const team = {
    ...catalogTeam('published', 'Published team'),
    regulation: 'M-A',
    pasteUrl,
    reports: [
      { event: 'Tournament', rank: '1st', sourceUrl: 'https://example.com' },
    ],
  };
  const s = await storage();
  const inUse = await useCatalogTeam(s, team);
  const before = JSON.stringify(s.teams()[0]);
  assert.deepEqual(wishlistedCatalogEntries(s.teams(), team), []);
  const bookmark = await addPokepasteToWishlist(
    s,
    payload,
    'M-C',
    [team],
    'doubles'
  );
  assert.notEqual(bookmark.id, inUse.id);
  assert.equal(bookmark.origin, 'catalog');
  assert.equal(bookmark.collection, 'wishlist');
  assert.deepEqual(bookmark.original, team);
  assert.deepEqual(bookmark.sources, [{ name: team.name, pasteUrl }]);
  assert.equal(
    JSON.stringify(s.teams().find((x) => x.id === inUse.id)),
    before
  );
  assert.deepEqual(wishlistedCatalogEntries(s.teams(), team), [bookmark]);
});

test('a Poképaste in My teams never counts as an existing Wishlist copy', async () => {
  const s = await storage();
  const bookmark = await addPokepasteToWishlist(
    s,
    payload,
    'M-C',
    [],
    'doubles'
  );
  const inUse = await useWishlistedTeam(s, bookmark.id);
  const before = JSON.stringify(s.teams()[0]);
  const fresh = await addPokepasteToWishlist(s, payload, 'M-C', [], 'doubles');
  assert.notEqual(fresh.id, inUse.id);
  assert.equal(fresh.collection, 'wishlist');
  assert.equal(
    JSON.stringify(s.teams().find((entry) => entry.id === inUse.id)),
    before
  );
});

test('catalog source ID matching preserves an existing bookmark when its URL changes', async () => {
  const s = await storage();
  const oldTeam = {
    ...catalogTeam('published'),
    pasteUrl: 'https://pokepast.es/1111111111111111',
  };
  const existing = await addCatalogToWishlist(s, oldTeam);
  const before = mark(s);
  const currentTeam = { ...oldTeam, pasteUrl };
  const result = await addPokepasteToWishlist(
    s,
    payload,
    'M-C',
    [currentTeam],
    'doubles'
  );
  assert.equal(result.id, existing.id);
  assertUnchanged(s, before);
});

test('catalog Use promotes an imported bookmark by source URL without replacing edits', async () => {
  const s = await storage();
  const imported = await addPokepasteToWishlist(
    s,
    payload,
    'M-C',
    [],
    'doubles'
  );
  await saveTeam(s, {
    ...imported,
    name: 'Edited import',
    members: imported.members.map((member, i) =>
      i ? member : { ...member, item: 'Edited item' }
    ),
  });
  const team = { ...catalogTeam('catalog'), pasteUrl };
  const before = s.teams()[0];
  assert.notEqual(before.original.id, team.id);
  assert.equal(wishlistedCatalogEntries([before], team)[0].id, before.id);
  assert.equal((await addCatalogToWishlist(s, team)).id, before.id);
  const promoted = await useCatalogTeam(s, team);
  const expected = { ...before };
  delete expected.collection;
  delete expected.wishlistOrder;
  assert.deepEqual(promoted, expected);
  assert.deepEqual(wishlistedCatalogEntries(s.teams(), team), []);
});

test('catalog matching ignores empty and noncanonical URLs and rejects multiple Wishlist copies', async () => {
  const team = { ...catalogTeam('catalog'), pasteUrl };
  const byId = {
    ...wish('id-copy'),
    original: { ...wish('id-copy').original, id: team.id },
  };
  const byUrl = {
    ...wish('url-copy'),
    original: { ...wish('url-copy').original, pasteUrl },
  };
  const s = await storage([
    byId,
    byUrl,
    { ...snapshot('in-use'), original: { ...byUrl.original } },
  ]);
  const before = mark(s);
  const entries = (t) => wishlistedCatalogEntries(s.teams(), t);
  assert.deepEqual(
    entries(team).map((e) => e.id),
    ['id-copy', 'url-copy']
  );
  await assert.rejects(
    useCatalogTeam(s, team),
    (error) =>
      error instanceof SavedTeamError &&
      /Multiple copies are in Wishlist/.test(error.message)
  );
  assertUnchanged(s, before);
  assert.equal(s.backend.writes, 0);
  const other = { ...catalogTeam('other'), pasteUrl: '' };
  assert.deepEqual(entries(other), []);
  const bad = { ...other, pasteUrl: 'not a canonical URL' };
  const badEntry = {
    ...byUrl,
    original: { ...byUrl.original, pasteUrl: bad.pasteUrl },
  };
  assert.deepEqual(wishlistedCatalogEntries([badEntry], bad), []);
  const vrUrl = 'https://www.vrpastes.com/AbC12345';
  const vrEntry = {
    ...byUrl,
    original: { ...byUrl.original, pasteUrl: vrUrl },
  };
  assert.equal(
    wishlistedCatalogEntries([vrEntry], { ...other, pasteUrl: vrUrl })[0].id,
    byUrl.id
  );
});

test('Poképaste import failures leave the saved list untouched', async () => {
  const initial = [snapshot('keep')];
  const s = await storage(initial);
  const before = mark(s);
  const bad = { ...payload, paste: 'not a team' };
  await assert.rejects(
    addPokepasteToWishlist(s, bad, 'M-C', [], 'doubles'),
    /six sets/
  );
  assertUnchanged(s, before);
  assert.equal(s.backend.writes, 0);
  const quota = await failing(initial);
  await assert.rejects(
    addPokepasteToWishlist(quota, payload, 'M-C', [], 'doubles'),
    backendFailure
  );
  assertUnchanged(quota, before);
  const full = await storage(many(2000, (i) => snapshot(`t${i}`)));
  await assert.rejects(
    addPokepasteToWishlist(full, payload, 'M-C', [], 'doubles'),
    limitFailure
  );
  assert.equal(full.teams().length, 2000);
  assert.equal(full.backend.writes, 0);
});

test('at the 2,000-team limit promotion works but new bookmarks and copies fail untouched', async () => {
  const full = [...many(1999, (i) => snapshot(`t${i}`)), wish('w')];
  const s = await storage(full);
  await assert.rejects(
    addCatalogToWishlist(s, catalogTeam('new')),
    limitFailure
  );
  await assert.rejects(useCatalogTeam(s, catalogTeam('new')), limitFailure);
  assert.equal(s.teams().length, 2000);
  assert.equal(s.backend.writes, 0);
  const promoted = await useCatalogTeam(s, catalogTeam('w'));
  assert.equal(promoted.id, 'w');
  assert.equal(promoted.collection, undefined);
  const saved = s.teams();
  assert.equal(saved.length, 2000);
  assert.equal(saved.filter(isSavedTeam).length, 2000);
  assert.equal(s.backend.writes, 1);
});

const singlesSnapshot = (id) => ({
  ...newSavedTeam({ ...catalogTeam(id), format: 'singles' }),
  id,
});

test('Saved ordering, reordering and the current marker stay within one format', async () => {
  const s = await storage([
    snapshot('d1'),
    snapshot('d2'),
    singlesSnapshot('s1'),
    singlesSnapshot('s2'),
  ]);
  const ids = (format) => orderedSaved(s.teams(), format).map(({ id }) => id);
  assert.deepEqual(ids('singles').toSorted(), ['s1', 's2']);
  assert.deepEqual(ids('doubles').toSorted(), ['d1', 'd2']);

  const doublesBefore = ids('doubles');
  await reorderSaved(s, ids('singles').toReversed(), ids('singles'), 'singles');
  assert.deepEqual(ids('doubles'), doublesBefore);
  assert.deepEqual(
    s
      .teams()
      .filter((team) => team.id.startsWith('d'))
      .map((team) => team.savedOrder),
    [undefined, undefined]
  );

  await setCurrentTeam(s, 'd1', true);
  await setCurrentTeam(s, 's2', true);
  assert.deepEqual(
    s
      .teams()
      .filter((team) => team.current)
      .map(({ id }) => id)
      .sort(),
    ['d1', 's2']
  );
  assert.equal(shortcutTeam(s, 'singles').id, 's2');
  assert.equal(shortcutTeam(s, 'doubles').id, 'd1');
  await setCurrentTeam(s, 's2', false);
  assert.equal(s.teams().find((team) => team.id === 'd1').current, true);
});

test('the current shortcut team ignores the other format', async () => {
  const s = await storage([snapshot('d1')]);
  await setCurrentTeam(s, 'd1', true);
  assert.equal(shortcutTeam(s, 'singles'), null);
  assert.equal(shortcutTeam(s, 'doubles').id, 'd1');
});

test('Wishlist bookmarks and live Saved lookups ignore the other format', async () => {
  const team = { ...catalogTeam('published'), pasteUrl };
  const singlesTeam = { ...team, format: 'singles' };
  const s = await storage();
  const bookmark = await addCatalogToWishlist(s, team);
  assert.deepEqual(wishlistedCatalogEntries(s.teams(), team), [bookmark]);
  assert.deepEqual(wishlistedCatalogEntries(s.teams(), singlesTeam), []);
  const singlesBookmark = await addCatalogToWishlist(s, singlesTeam);
  assert.equal(singlesBookmark.original.format, 'singles');
  assert.equal(s.teams().length, 2);
  const paste = await storage();
  await addPokepasteToWishlist(paste, payload, 'M-C', [], 'doubles');
  const imported = await addPokepasteToWishlist(
    paste,
    payload,
    'M-C',
    [],
    'singles'
  );
  assert.equal(imported.original.format, 'singles');
  assert.equal(paste.teams().length, 2);

  const saved = await storage([snapshot('d1'), singlesSnapshot('s1')]);
  assert.equal(liveSavedTeam(saved, 'd1', 'doubles').id, 'd1');
  assert.equal(liveSavedTeam(saved, 'd1', 'singles'), null);
  assert.equal(liveSavedTeam(saved, 'd1').id, 'd1');
});

test('the remembered open team must be live in the requested format', async () => {
  const store = await storage([snapshot('d1'), singlesSnapshot('s1')]);
  const open = {
    [savedOpenTeamKey('doubles')]: 'd1',
    [savedOpenTeamKey('singles')]: 'd1',
  };
  const s = { getItem: (key) => open[key] ?? null };
  assert.equal(savedOpenTeam(s, store, 'doubles'), 'd1');
  assert.equal(savedOpenTeam(s, store, 'singles'), null);
  open[savedOpenTeamKey('doubles')] = 'gone';
  assert.equal(savedOpenTeam(s, store, 'doubles'), null);
});
