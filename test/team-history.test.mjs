import assert from 'node:assert/strict';
import test from 'node:test';
import {
  catalogSuggestions,
  favoriteMembersFor,
  originalMemberFor,
  originalSpreadSuggestion,
  newSavedTeam,
  newCustomTeam,
  parseSavedTeams,
  saveTeam,
} from '../src/lib/workbench.ts';
import { createTeamStore, memoryBackend } from '../src/lib/team-store.ts';

const member = (pokemon, extra = {}) => ({
  pokemon,
  item: null,
  ability: null,
  moves: [],
  nature: null,
  spread: null,
  ...extra,
});
const recorded = (options) =>
  options.filter(
    (option) =>
      option.totalCount || option.original || option.inGame || option.favorite
  );
const sourceTeam = () => ({
  id: 'catalog-id',
  sheetIds: ['sheet'],
  name: 'Published',
  creator: 'author',
  regulation: 'M-C',
  publishedAt: 'date',
  pasteUrl: '',
  replicaCode: null,
  replicaStatus: '',
  reports: [],
  members: Array.from({ length: 6 }, (_, i) =>
    member('Pokemon' + i, { mystery: i, moves: ['Protect'] })
  ),
  paste: null,
  pasteNotes: null,
});
const memory = async (teams = []) => {
  const backend = memoryBackend(teams);
  const store = createTeamStore(backend);
  await store.load();
  return { backend, store };
};

test('grouped saves retain the stored original', async () => {
  const { store } = await memory();
  const initial = newSavedTeam(sourceTeam());
  initial.members[0].mystery = 'keep';
  await saveTeam(store, initial);
  let candidate = structuredClone(store.teams()[0]);
  candidate.members[0].item = 'Orb';
  let saved = (await saveTeam(store, candidate))[0];
  candidate = structuredClone(saved);
  candidate.members[0].ability = 'Ability';
  saved = (await saveTeam(store, candidate))[0];
  assert.equal(saved.members[0].item, 'Orb');
  candidate = structuredClone(saved);
  candidate.name = 'Renamed';
  saved = (await saveTeam(store, candidate))[0];
  assert.equal(saved.name, 'Renamed');
  assert.equal(saved.original.name, 'Published');
  assert.equal(saved.original.members[0].item, null);
  assert.equal(saved.original.creator, 'author');
  assert.equal(saved.id, initial.id);
});

test('no-op, invalid candidate, corrupt storage, and failed writes preserve data', async () => {
  const { backend, store } = await memory();
  const saved = newSavedTeam(sourceTeam());
  await saveTeam(store, saved);
  const list = store.teams();
  const writes = backend.writes;
  assert.equal(await saveTeam(store, list[0]), list);
  assert.equal(backend.writes, writes);
  const invalid = structuredClone(list[0]);
  invalid.members[0].pokemon = '!!!';
  await assert.rejects(saveTeam(store, invalid));
  assert.equal(store.teams(), list);
  assert.equal(backend.writes, writes);
  backend.fail = true;
  const renamed = structuredClone(list[0]);
  renamed.name = 'Renamed';
  await assert.rejects(saveTeam(store, renamed), /Quota exceeded/);
  assert.equal(store.teams(), list);
  const corrupt = memoryBackend([{ ...saved, members: [] }]);
  const unreadable = createTeamStore(corrupt);
  await assert.rejects(unreadable.load());
  await assert.rejects(saveTeam(unreadable, saved));
  assert.equal(corrupt.writes, 0);
});

test('legacy origin defaults without inventing it and retains custom starting metadata', () => {
  const custom = newCustomTeam(
    'Mine',
    'M-C',
    Array.from(
      { length: 6 },
      (_, i) =>
        'P' +
        i +
        ' @ Item\nAbility: Ability\nEVs: 32 HP\nAdamant Nature\n- One\n- Two\n- Three\n- Four'
    ).join('\n\n'),
    'doubles'
  );
  assert.equal(custom.origin, 'custom');
  assert.deepEqual(custom.original.sheetIds, []);
  assert.equal(custom.original.replicaCode, null);
  const legacy = newSavedTeam(sourceTeam());
  legacy.history = [
    {
      id: 'legacy',
      savedAt: '2026-10-01T00:00:00.000Z',
      label: 'Edit',
      name: legacy.name,
      members: legacy.members,
    },
  ];
  delete legacy.origin;
  const loaded = parseSavedTeams([legacy])[0];
  assert.equal(loaded.origin, undefined);
  assert.equal(loaded.history, undefined);
});

test('invalid incoming sources and originals cannot hide behind retained fields', async () => {
  const { backend, store } = await memory();
  const saved = (await saveTeam(store, newSavedTeam(sourceTeam())))[0];
  const before = store.teams();
  const writes = backend.writes;
  for (const mutate of [
    (t) => {
      t.sources = [{ name: 'Bad', pasteUrl: 'javascript:bad' }];
    },
    (t) => {
      t.original.creator = 42;
    },
    (t) => {
      t.original.members = [];
    },
  ]) {
    const candidate = structuredClone(saved);
    mutate(candidate);
    await assert.rejects(saveTeam(store, candidate));
    assert.equal(store.teams(), before);
    assert.equal(backend.writes, writes);
  }
});

test('stale metadata copies cannot replace stored provenance', async () => {
  const { store } = await memory();
  const initial = (await saveTeam(store, newSavedTeam(sourceTeam())))[0];
  const edited = (await saveTeam(store, { ...initial, name: 'Edited' }))[0];
  const stale = structuredClone(edited);
  stale.original.creator = 'Wrong';
  stale.origin = 'custom';
  stale.sources = [
    { name: 'Extra', pasteUrl: 'https://pokepast.es/1234567890abcdef' },
  ];
  const metadata = (await saveTeam(store, stale))[0];
  assert.deepEqual(metadata.original, initial.original);
  assert.equal(metadata.origin, 'catalog');
  assert.deepEqual(metadata.sources, stale.sources);
  stale.name = 'Next';
  const next = (await saveTeam(store, stale))[0];
  assert.deepEqual(next.original, initial.original);
});

test('full detached provenance survives reload and edits', async () => {
  const source = sourceTeam();
  Object.assign(source, {
    pasteUrl: 'https://pokepast.es/1234567890abcdef',
    replicaCode: 'CODE',
    replicaStatus: 'Verified',
    pasteNotes: 'Notes',
    pasteError: 'Historical warning',
    reports: [
      { event: 'Cup', rank: '1', sourceUrl: 'https://example.com/result' },
    ],
    extraEvidence: { retained: true },
  });
  source.members.forEach((m, i) => {
    m.set = m.pokemon + '\nIVs: ' + i + ' Atk\n- Protect';
  });
  const baseline = structuredClone(source);
  const { backend, store } = await memory();
  await saveTeam(store, newSavedTeam(source));
  source.members = [];
  source.creator = 'Refreshed catalog';
  const reopened = createTeamStore(backend);
  await reopened.load();
  const loaded = reopened.teams()[0];
  assert.deepEqual(loaded.original, baseline);
  const candidate = structuredClone(loaded);
  candidate.name = 'Changed';
  candidate.members.reverse();
  candidate.members[0].mystery = { edited: true };
  candidate.members[0].set += '\nShiny: Yes';
  const edited = (await saveTeam(reopened, candidate))[0];
  assert.deepEqual(edited.original, baseline);
  assert.deepEqual(edited.sources, loaded.sources);
  assert.equal(edited.id, loaded.id);
});

test('custom and legacy starting originals survive edits without inferred origin', async () => {
  const custom = newCustomTeam(
    'Custom',
    'M-C',
    Array.from(
      { length: 6 },
      (_, i) =>
        'Pokemon' +
        i +
        ' @ Item\nAbility: Ability\nEVs: 32 HP\nAdamant Nature\n- One\n- Two\n- Three\n- Four'
    ).join('\n\n'),
    'doubles'
  );
  const legacy = newSavedTeam(sourceTeam());
  delete legacy.origin;
  delete legacy.original.creator;
  for (const initial of [custom, legacy]) {
    const { store } = await memory();
    const saved = (await saveTeam(store, initial))[0];
    const edited = (await saveTeam(store, { ...saved, name: 'First' }))[0];
    const second = (await saveTeam(store, { ...edited, name: 'Second' }))[0];
    assert.equal(second.origin, initial.origin);
    assert.deepEqual(second.original, initial.original);
  }
});

test('original recommendations prefer exact identity then only successful equal battle forms', () => {
  const self = member('Raichu-Mega-Y');
  const resolved = member('Raichu', { item: 'Raichunite Y' });
  const exact = member('raichu mega y', { item: 'Rare item' });
  assert.equal(originalMemberFor(self, [resolved, exact]), exact);
  assert.equal(originalMemberFor(self, [resolved]), resolved);
  assert.equal(originalMemberFor(self, [member('Raichu')]), undefined);
  assert.equal(originalMemberFor(self, [member('Raichu-Mega-X')]), undefined);
  const invalid = member('Raichu-Mega-Y', { item: 'Raichunite X' });
  assert.equal(originalMemberFor(resolved, [invalid]), undefined);
  const unknown = member('Unlisted-Species', { item: 'Rare item' });
  assert.equal(
    originalMemberFor(member('unlisted species'), [unknown]),
    unknown
  );
  assert.equal(
    originalMemberFor(member('Other unknown'), [unknown]),
    undefined
  );
});

test('original field choices lead in published order without inflating catalog counts or scores', () => {
  const self = member('Weavile', { item: 'Life Orb', ability: 'Pressure' });
  const original = member('Weavile', {
    item: 'Rare original item',
    ability: 'Pickpocket',
    nature: 'jolly',
    moves: ['Snatch', 'Protect', 'snatch', 'Ice Shard'],
  });
  const catalog = [
    {
      ...sourceTeam(),
      members: [
        member('Weavile', {
          item: 'Life Orb',
          ability: 'Pressure',
          nature: 'Jolly',
          moves: ['Protect', 'Ice Shard', 'Fake Out'],
        }),
      ],
    },
    {
      ...sourceTeam(),
      id: 'old',
      regulation: 'M-B',
      members: [
        member('Weavile', {
          item: 'Focus Sash',
          ability: 'Pickpocket',
          nature: 'Adamant',
          moves: ['Protect', 'Fake Out'],
        }),
      ],
    },
  ];
  const ordinary = catalogSuggestions(self, catalog, 'M-C');
  const promoted = catalogSuggestions(self, catalog, 'M-C', [], original);
  assert.deepEqual(promoted.items[0], {
    value: 'Rare original item',
    currentCount: 0,
    totalCount: 0,
    original: true,
  });
  assert.deepEqual(
    promoted.moves.slice(0, 4).map(({ value }) => value),
    ['Snatch', 'Protect', 'Ice Shard', 'Fake Out']
  );
  assert.deepEqual(promoted.moves[0], {
    value: 'Snatch',
    currentCount: 0,
    totalCount: 0,
    original: true,
  });
  for (const field of ['items', 'abilities', 'moves', 'natures']) {
    for (const row of ordinary[field]) {
      const actual = promoted[field].find(({ value }) => value === row.value);
      const { original: marker, ...unchanged } = actual;
      assert.deepEqual(unchanged, row);
      if (field === 'abilities' && row.value === 'Pickpocket')
        assert.equal(marker, true);
    }
  }
  assert.equal(promoted.natures[0].value, 'Jolly');
  assert.equal(promoted.natures[0].original, true);
  assert.equal(promoted.moves[1].currentCount, 1);
  assert.equal(promoted.moves[1].totalCount, 2);
  assert.equal(promoted.moves[2].original, true);
  assert.equal(promoted.moves[3].original, undefined);
});

test('in-game field choices follow originals and preserve catalog evidence', () => {
  const self = member('Weavile', { item: 'Life Orb', ability: 'Pressure' });
  const original = member('Weavile', {
    item: 'Rare original item',
    ability: 'Pickpocket',
    nature: 'Jolly',
    moves: ['Snatch', 'Protect', 'snatch', 'Ice Shard'],
  });
  const inGame = member('Weavile', {
    item: 'Focus Sash',
    ability: 'Pickpocket',
    nature: 'adamant',
    moves: ['protect', 'In-game move', 'Ice Shard'],
  });
  const catalog = [
    {
      ...sourceTeam(),
      members: [
        member('Weavile', {
          item: 'Life Orb',
          ability: 'Pressure',
          nature: 'Jolly',
          moves: ['Protect', 'Ice Shard', 'Fake Out'],
        }),
      ],
    },
    {
      ...sourceTeam(),
      id: 'old',
      regulation: 'M-B',
      members: [
        member('Weavile', {
          item: 'Focus Sash',
          ability: 'Pickpocket',
          nature: 'Adamant',
          moves: ['Protect', 'Fake Out'],
        }),
      ],
    },
  ];
  const ordinary = catalogSuggestions(self, catalog, 'M-C');
  const promoted = catalogSuggestions(
    self,
    catalog,
    'M-C',
    [],
    original,
    inGame
  );
  assert.deepEqual(
    promoted.items.slice(0, 2).map(({ value }) => value),
    ['Rare original item', 'Focus Sash']
  );
  assert.equal(promoted.items[0].original, true);
  assert.equal(promoted.items[1].inGame, true);
  assert.deepEqual(promoted.abilities[0], {
    ...ordinary.abilities.find(({ value }) => value === 'Pickpocket'),
    original: true,
    inGame: true,
  });
  assert.deepEqual(
    promoted.natures.slice(0, 2).map(({ value }) => value),
    ['Jolly', 'Adamant']
  );
  assert.equal(promoted.natures[1].inGame, true);
  assert.deepEqual(
    promoted.moves.slice(0, 4).map(({ value }) => value),
    ['Snatch', 'Protect', 'Ice Shard', 'In-game move']
  );
  assert.equal(promoted.moves[1].original, true);
  assert.equal(promoted.moves[1].inGame, true);
  assert.equal(promoted.moves[1].currentCount, 1);
  assert.equal(promoted.moves[1].totalCount, 2);
  assert.deepEqual(promoted.moves[3], {
    value: 'In-game move',
    currentCount: 0,
    totalCount: 0,
    inGame: true,
  });

  const catalogEvidence = (entry) => {
    const copy = { ...entry };
    delete copy.original;
    delete copy.inGame;
    return copy;
  };
  for (const field of ['items', 'abilities', 'moves', 'natures']) {
    for (const row of ordinary[field]) {
      assert.deepEqual(
        catalogEvidence(
          promoted[field].find(({ value }) => value === row.value)
        ),
        row
      );
    }
  }
});

test('in-game promotion filters blank values and uses Browse identity', () => {
  const choices = (target, saved) =>
    catalogSuggestions(target, [], 'M-C', [], undefined, saved);
  const fields = ['items', 'abilities', 'moves', 'natures'];
  const blank = choices(
    member('Weavile'),
    member('Weavile', {
      item: 'Unknown',
      ability: '',
      nature: 'Legacy',
      moves: ['', 'Unknown', '   '],
    })
  );
  for (const field of fields) assert.deepEqual(recorded(blank[field]), []);

  const mega = choices(
    member('Raichu'),
    member('Raichu-Mega-Y', {
      item: 'Raichunite',
      nature: 'bold',
      moves: ['Protect'],
    })
  );
  assert.equal(mega.items[0].value, 'Raichunite');
  assert.equal(mega.items[0].inGame, true);
  assert.equal(mega.natures[0].value, 'Bold');
  assert.equal(mega.moves[0].value, 'Protect');

  for (const [target, saved] of [
    [member('Floette'), member('Floette-Eternal', { item: 'Eternal item' })],
    [member('Floette-Eternal'), member('Floette', { item: 'Ordinary item' })],
  ]) {
    const separated = choices(target, saved);
    for (const field of fields)
      assert.deepEqual(recorded(separated[field]), []);
  }
});

test('original field recommendations reject unrelated forms, unknown values, and nonstandard natures', () => {
  const self = member('Rotom-Wash');
  const unrelated = member('Rotom-Heat', {
    item: 'Rare',
    ability: 'Levitate',
    nature: 'Timid',
    moves: ['Overheat'],
  });
  const choices = (target, original) =>
    catalogSuggestions(target, [], 'M-C', [], original);
  for (const field of ['items', 'abilities', 'moves', 'natures'])
    assert.deepEqual(recorded(choices(self, unrelated)[field]), []);
  const unknown = member('Unlisted-Species', {
    item: 'Rare',
    ability: '---',
    nature: 'Legacy',
    moves: ['---', 'Unknown', 'Protect'],
  });
  const result = choices(member('unlisted species'), unknown);
  assert.equal(result.items[0].value, 'Rare');
  assert.deepEqual(result.abilities, []);
  assert.deepEqual(result.natures, []);
  assert.deepEqual(
    result.moves.map(({ value }) => value),
    ['Protect']
  );
  assert.deepEqual(
    recorded(choices(self, member('Rotom-Wash', { item: 'Unknown' })).items),
    []
  );
});

test('original EV recommendation keeps the selected Nature without changing the original', () => {
  const self = member('Raichu', {
    item: 'Raichunite Y',
    nature: 'tImId',
    spread: '18 HP / 25 Def / 23 Spe',
  });
  const original = {
    ...self,
    spread: '18 HP / 24 Def / 24 Spe',
    nature: 'timid',
  };
  const unchanged = structuredClone(original);
  const changed = originalSpreadSuggestion(self, original);
  assert.equal(changed.nature, 'Timid');
  assert.equal(changed.spread, original.spread);
  assert.equal(changed.source, 'Original team');
  assert.equal(changed.original, true);
  assert.deepEqual(original, unchanged);
  assert.equal(
    originalSpreadSuggestion(self, { ...original, nature: 'Bold' }),
    undefined
  );
  for (const nature of [null, 'Legacy', 'Bold'])
    assert.equal(
      originalSpreadSuggestion({ ...self, nature }, original),
      undefined
    );
  const withoutNature = { ...self };
  delete withoutNature.nature;
  assert.equal(originalSpreadSuggestion(withoutNature, original), undefined);
});

test('Favorite teams promote all distinct field values in fit+order sequence and respect Item Clause', () => {
  const target = member('Weavile');
  const teammates = [member('Incineroar', { item: 'Assault Vest' })];
  const m = (item, ability, nature, moves) =>
    member('Weavile', { item, ability, nature, moves });
  const orig = m('Life Orb', 'Pressure', 'Jolly', ['Protect']);
  const inGame = m('Focus Sash', 'Pickpocket', 'Adamant', ['Fake Out']);
  const favLowFit = {
    id: 'fav-1',
    name: 'Fav 1',
    members: [
      m('Choice Band', 'Pressure', 'Careful', ['Knock Off', 'Fake Out']),
      member('Rotom-Wash'),
    ],
  };
  const favHighFit = {
    id: 'fav-2',
    name: 'Fav 2',
    members: [
      m('Clear Amulet', 'Pickpocket', 'Impish', ['Ice Spinner']),
      teammates[0],
    ],
  };
  const favBlocked = { id: 'f3', name: 'F3', members: [m('Assault Vest')] };
  const catTeam = {
    ...sourceTeam(),
    members: [m('Sitrus Berry', 'Pressure', 'Timid', ['Taunt'])],
  };
  const matched = favoriteMembersFor(
    target,
    [favLowFit, favHighFit],
    teammates
  );
  assert.deepEqual(
    matched.map((x) => x.teamName),
    ['Fav 2', 'Fav 1']
  );
  const res = catalogSuggestions(
    target,
    [catTeam],
    'M-C',
    teammates,
    orig,
    inGame,
    [favLowFit, favHighFit, favBlocked]
  );
  assert.deepEqual(
    recorded(res.items).map((x) => [
      x.value,
      x.original,
      x.inGame,
      x.favorite,
      x.totalCount,
    ]),
    [
      ['Life Orb', true, undefined, undefined, 0],
      ['Focus Sash', undefined, true, undefined, 0],
      ['Clear Amulet', undefined, undefined, true, 0],
      ['Choice Band', undefined, undefined, true, 0],
      ['Sitrus Berry', undefined, undefined, undefined, 1],
    ]
  );
  assert.equal(res.abilities[0].original && res.abilities[0].favorite, true);
  assert.equal(res.abilities[0].totalCount, 1);
  assert.equal(res.abilities[1].inGame && res.abilities[1].favorite, true);
  assert.deepEqual(
    recorded(res.natures).map((x) => x.value),
    ['Jolly', 'Adamant', 'Impish', 'Careful', 'Timid']
  );
  assert.equal(res.natures.length, 25);
  assert.deepEqual(
    recorded(res.moves).map((x) => x.value),
    ['Protect', 'Fake Out', 'Ice Spinner', 'Knock Off', 'Taunt']
  );
  const fakeOut = res.moves.find((x) => x.value === 'Fake Out');
  assert.equal(fakeOut.inGame && fakeOut.favorite, true);
});
