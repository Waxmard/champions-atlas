import assert from 'node:assert/strict';
import test from 'node:test';
import { Timestamp } from 'firebase/firestore';
import { normalize } from '../src/lib/catalog.ts';
import { pokemonId } from '../src/lib/pokemon-names.ts';
import {
  decodeCurrentSetCloud,
  inspectCurrentSetCloud,
} from '../src/lib/current-set-sync.ts';
import { canonicalMember } from '../src/lib/member-validation.ts';
import {
  applyGuardedStorageWrites,
  composeSyncCache,
  dropSentSyncFailures,
  migrateStoredData,
  readSyncCache,
  readSyncCacheSnapshot,
  readSyncLog,
  recordSyncFailure,
  saveSyncRebase,
  syncLogKey,
  syncRecordKey,
  syncOutboxKey,
  writeSyncCache,
} from '../src/lib/storage-migration.ts';
import {
  currentSetsKey,
  inspectCurrentSets,
  inspectRawCurrentSet,
  readCurrentSets,
  readCurrentSetsValue,
  rebaseStagedCurrentSets,
  resolveLegacyDuplicates,
  stageCurrentSets,
} from '../src/lib/current-sets.ts';
import {
  activeSpreadSource,
  memberSetSignature,
} from '../src/lib/spread-provenance.ts';

function member(changes = {}) {
  return {
    pokemon: 'Pikachu',
    item: 'Light Ball',
    ability: 'Static',
    moves: ['Protect', 'Thunderbolt'],
    nature: 'Adamant',
    spread: '2 HP / 32 Atk / 32 Spe',
    ...changes,
  };
}

function legacyRegistry() {
  const base = member({
    pokemon: 'Garchomp',
    item: 'Life Orb',
    ability: 'Rough Skin',
    moves: ['Protect', 'Earthquake'],
  });
  return [
    { id: 'garchomp', member: base },
    {
      id: 'garchompmegaz',
      member: {
        ...base,
        pokemon: 'Garchomp-Mega-Z',
        item: 'Garchompite Z',
        set: 'Garchomp-Mega-Z @ Garchompite Z\nAbility: Rough Skin\nAdamant Nature\nEVs: 2 HP / 32 Atk / 32 Spe\n- Protect\n- Earthquake',
        customMetadata: { source: 'legacy', preserved: true },
      },
    },
  ];
}

function fakeStorage(initial = {}) {
  const entries = new Map(Object.entries(initial));
  let writes = 0;
  return {
    get entries() {
      return entries;
    },
    get writes() {
      return writes;
    },
    storage: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => {
        writes += 1;
        entries.set(key, value);
      },
      removeItem: (key) => {
        writes += 1;
        entries.delete(key);
      },
    },
  };
}

test('canonicalMember reorders spreads and their EVs line only', () => {
  const original = member({
    spread: '32 Spe / 32 Atk / 2 HP',
    set: [
      'Pika @ Light Ball',
      'Ability: Static',
      'EVs: 32 Spe / 32 Atk / 2 HP',
      'Adamant Nature',
      '- Protect',
      '- Thunderbolt',
      'Custom note',
    ].join('\n'),
  });
  const canonical = canonicalMember(original);

  assert.equal(canonical.spread, '2 HP / 32 Atk / 32 Spe');
  assert.equal(
    canonical.set,
    [
      'Pika @ Light Ball',
      'Ability: Static',
      'EVs: 2 HP / 32 Atk / 32 Spe',
      'Adamant Nature',
      '- Protect',
      '- Thunderbolt',
      'Custom note',
    ].join('\n')
  );
  assert.equal(original.spread, '32 Spe / 32 Atk / 2 HP');
});

test('canonicalMember drops zeroes, rescales legacy spreads, and fixes nature casing', () => {
  assert.equal(
    canonicalMember(member({ spread: '0 HP / 32 Atk / 32 Spe' })).spread,
    '32 Atk / 32 Spe'
  );
  assert.equal(
    canonicalMember(member({ spread: '252 Atk / 252 Spe / 4 HP' })).spread,
    '1 HP / 32 Atk / 32 Spe'
  );
  const relaxed = canonicalMember(
    member({ nature: 'adamant', set: 'Pika\nadamant Nature\n- Protect' })
  );
  assert.equal(relaxed.nature, 'Adamant');
  assert.equal(relaxed.set, 'Pika\nAdamant Nature\n- Protect');
  assert.equal(
    canonicalMember(member({ nature: 'Not a nature' })).nature,
    'Not a nature'
  );
  assert.equal(canonicalMember(member({ nature: null })).nature, null);
});

test('canonicalMember preserves what it cannot canonicalize and is idempotent', () => {
  const unparseable = canonicalMember(member({ spread: 'lots of speed' }));
  assert.equal(unparseable.spread, 'lots of speed');
  const empty = canonicalMember(
    member({ spread: null, set: 'Pika\nEVs: 2 HP' })
  );
  assert.equal(empty.spread, null);
  assert.equal(empty.set, 'Pika\nEVs: 2 HP');
  const extra = canonicalMember(
    member({ spread: '32 Spe / 2 HP', metadata: { keep: true } })
  );
  assert.deepEqual(extra.metadata, { keep: true });
  assert.deepEqual(canonicalMember(extra), extra);
});

test('canonicalMember canonicalizes item, ability, and move spellings', () => {
  const canonical = canonicalMember(
    member({
      item: 'leftovers',
      ability: 'limber',
      moves: ['u-turn', 'protect'],
      spread: '32 Spe / 2 HP',
      set: [
        'Pika @ leftovers',
        'Ability: limber',
        'adamant Nature',
        'EVs: 32 Spe / 2 HP',
        '- u-turn',
      ].join('\n'),
    })
  );

  assert.equal(canonical.item, 'Leftovers');
  assert.equal(canonical.ability, 'Limber');
  assert.deepEqual(canonical.moves, ['U-turn', 'Protect']);
  assert.equal(
    canonical.set,
    [
      'Pika @ Leftovers',
      'Ability: Limber',
      'Adamant Nature',
      'EVs: 2 HP / 32 Spe',
      '- U-turn',
    ].join('\n')
  );

  const unknown = canonicalMember(
    member({
      item: 'Homebrew Item',
      ability: 'Not Real',
      moves: ['Totally Fake'],
    })
  );
  assert.equal(unknown.item, 'Homebrew Item');
  assert.equal(unknown.ability, 'Not Real');
  assert.deepEqual(unknown.moves, ['Totally Fake']);

  assert.deepEqual(
    canonicalMember(member({ moves: ['Protect', 'Fake Out'] })).moves,
    ['Protect', 'Fake Out']
  );
  assert.equal(
    canonicalMember(member({ item: 'Staraptorite' })).item,
    'Staraptorite'
  );
  assert.equal(
    canonicalMember(member({ set: 'Pika @ leftovers\nMystery @ sitrus berry' }))
      .set,
    'Pika @ Leftovers\nMystery @ sitrus berry'
  );
});

test('canonicalMember corrects one-letter typos with a single match', () => {
  const cases = [
    member({
      pokemon: 'Gengar-Mega',
      item: 'Gengarite',
      ability: 'curse body',
      moves: ['Grassy Slide', 'Wave Crush', 'Last Respect'],
      set: 'Gengar-Mega @ Gengarite\nAbility: curse body\n- Grassy Slide',
    }),
    member({ item: 'Raihunite Y', ability: 'Adatability' }),
    member({ item: 'Charizardite Z', ability: 'Ability0', moves: ['Move 0A'] }),
    member({ item: 'Item0', ability: 'Curs' }),
  ];
  const [gengar, raichu, ambiguous, short] = cases.map(canonicalMember);

  assert.equal(gengar.ability, 'Cursed Body');
  assert.deepEqual(gengar.moves, [
    'Grassy Glide',
    'Wave Crash',
    'Last Respects',
  ]);
  assert.equal(
    gengar.set,
    'Gengar-Mega @ Gengarite\nAbility: Cursed Body\n- Grassy Glide'
  );
  assert.equal(raichu.item, 'Raichunite Y');
  assert.equal(raichu.ability, 'Adaptability');
  assert.equal(ambiguous.item, 'Charizardite Z');
  assert.equal(ambiguous.ability, 'Ability0');
  assert.deepEqual(ambiguous.moves, ['Move 0A']);
  assert.equal(short.item, 'Item0');
  assert.equal(short.ability, 'Curs');
  for (const once of [gengar, raichu, ambiguous, short])
    assert.deepEqual(canonicalMember(once), once);
});

test('migrateStoredData rewrites current sets once', () => {
  const legacy = member({
    pokemon: 'Pokemon0',
    nature: 'adamant',
    spread: '32 Spe / 32 Atk / 2 HP',
    item: 'leftovers',
    ability: 'limber',
    moves: ['protect', 'u-turn'],
  });
  const store = fakeStorage({
    [currentSetsKey]: JSON.stringify([
      { id: 'pikachu', member: { ...legacy, pokemon: 'Pikachu' } },
    ]),
  });

  migrateStoredData(store.storage);
  const rawSets = store.entries.get(currentSetsKey);
  assert.ok(rawSets.includes('"item":"Leftovers"'));
  assert.ok(rawSets.includes('"ability":"Limber"'));
  assert.ok(rawSets.includes('"moves":["Protect","U-turn"]'));
  const savedSets = JSON.parse(rawSets);
  assert.equal(savedSets[0].member.spread, '2 HP / 32 Atk / 32 Spe');
  assert.equal(savedSets[0].member.nature, 'Adamant');
  assert.equal(store.writes, 1);

  migrateStoredData(store.storage);
  assert.equal(store.writes, 1);
});

test('canonicalMember keeps the pre-Mega ability of Mega Evolving Pokémon', () => {
  const gengar = member({
    pokemon: 'Gengar-Mega',
    item: 'Gengarite',
    ability: 'Shadow Tag',
    moves: ['Protect', 'Shadow Ball', 'Sludge Bomb', 'Focus Blast'],
    spread: '2 HP / 32 SpA / 32 Spe',
    set: 'Gengar-Mega @ Gengarite\nAbility: Shadow Tag\nShiny: Yes\n- Protect',
  });
  const filled = canonicalMember(gengar);
  assert.equal(filled.ability, 'Cursed Body');
  assert.equal(
    filled.set,
    'Gengar-Mega @ Gengarite\nAbility: Cursed Body\nShiny: Yes\n- Protect'
  );

  const charizard = member({
    pokemon: 'Charizard-Mega-Y',
    item: 'Charizardite Y',
    ability: 'Drought',
    set: 'Zard (Charizard-Mega-Y) @ Charizardite Y\nAbility: Drought\n- Protect',
  });
  const cleared = canonicalMember(charizard);
  assert.equal(cleared.ability, null);
  assert.equal(
    cleared.set,
    'Zard (Charizard-Mega-Y) @ Charizardite Y\n- Protect'
  );

  const kept = [
    ['Scrafty-Mega', 'Scraftinite', 'Intimidate'],
    ['Tyranitar-Mega', 'Tyranitarite', 'Sand Stream'],
    ['Charizard', 'Leftovers', 'Blaze'],
    ['Gardevoir-Mega', 'Gardevoirite', 'Triage'],
    ['Pokemon0', 'Leftovers', 'Drought'],
  ].map(([pokemon, item, ability]) => member({ pokemon, item, ability }));
  for (const entry of kept)
    assert.equal(canonicalMember(entry).ability, entry.ability);

  const unheld = member({
    pokemon: 'Gengar',
    item: null,
    ability: 'Shadow Tag',
  });
  assert.equal(canonicalMember(unheld).ability, 'Cursed Body');

  for (const entry of [gengar, charizard, unheld, ...kept]) {
    const once = canonicalMember(entry);
    assert.deepEqual(canonicalMember(once), once);
  }

  const borrowed = {
    ...gengar,
    spreadSource: {
      pasteUrl: 'https://pokepast.es/0000000000000000',
      videoUrls: ['https://www.youtube.com/watch?v=00000000000'],
      sourceSet: '',
      originalSet: '',
      appliedSignature: memberSetSignature(gengar),
      borrowedNature: false,
    },
  };
  assert.notEqual(activeSpreadSource(canonicalMember(borrowed)), null);

  const store = fakeStorage({
    [currentSetsKey]: JSON.stringify([{ id: 'gengar', member: gengar }]),
  });
  migrateStoredData(store.storage);
  assert.equal(readCurrentSets(store.storage)[0].member.ability, 'Cursed Body');
  assert.ok(!store.entries.get(currentSetsKey).includes('Shadow Tag'));
});

test('migrateStoredData leaves unreadable data untouched', () => {
  const store = fakeStorage({
    [currentSetsKey]: '{"not":"a set list"',
  });
  migrateStoredData(store.storage);
  assert.equal(store.writes, 0);
  assert.equal(store.entries.get(currentSetsKey), '{"not":"a set list"');
});
function syncCacheRecord(fields) {
  return JSON.stringify({
    setsBase: null,
    setsLocal: [],
    ...fields,
  });
}
test('Mega-Z duplicates keep the canonical slot and drop the legacy one', () => {
  const pairs = [
    ['Garchomp', 'Garchomp-Mega-Z'],
    ['Lucario', 'Lucario-Mega-Z'],
    ['Absol', 'Absol-Mega-Z'],
    ['Palafin', 'Palafin-Hero'],
  ];
  for (const [base, megaZ] of pairs) {
    const sets = [
      { id: pokemonId(base), member: member({ pokemon: base }) },
      { id: normalize(megaZ), member: member({ pokemon: megaZ }) },
    ];
    assert.deepEqual(
      resolveLegacyDuplicates(inspectCurrentSets(sets)).map(
        ({ originalId, id }) => [originalId, id]
      ),
      [[pokemonId(base), pokemonId(base)]]
    );
    const store = fakeStorage({
      [currentSetsKey]: JSON.stringify(sets),
    });
    assert.deepEqual(readCurrentSets(store.storage), [
      { id: pokemonId(base), member: sets[0].member },
    ]);

    migrateStoredData(store.storage);
    assert.equal(store.writes, 1);
    assert.deepEqual(JSON.parse(store.entries.get(currentSetsKey)), [
      { id: pokemonId(base), member: sets[0].member },
    ]);
    migrateStoredData(store.storage);
    assert.equal(store.writes, 1);
  }
});

test('a lone legacy Mega-Z slot normalizes without touching its member', () => {
  const lone = [
    { id: 'garchompmegaz', member: member({ pokemon: 'Garchomp-Mega-Z' }) },
  ];
  assert.deepEqual(inspectRawCurrentSet(lone[0]), {
    originalId: 'garchompmegaz',
    id: 'garchomp',
    member: lone[0].member,
  });
  assert.deepEqual(readCurrentSetsValue(lone), [
    { id: 'garchomp', member: lone[0].member },
  ]);
  const read = fakeStorage({
    [currentSetsKey]: JSON.stringify(lone),
  });
  assert.deepEqual(readCurrentSets(read.storage), [
    { id: 'garchomp', member: lone[0].member },
  ]);
});

test('in-game set ids saved under the old Meowstic Mega rule move to the new id', () => {
  const meowstic = member({ pokemon: 'Meowstic-M-Mega' });
  const sets = [
    { id: 'meowsticm', member: meowstic },
    { id: 'meowsticmcopy2', member: meowstic },
  ];
  assert.deepEqual(
    sets.map((set) => inspectRawCurrentSet(set).id),
    ['meowstic', 'meowsticcopy2']
  );
  assert.deepEqual(
    readCurrentSetsValue(sets).map(({ id }) => id),
    ['meowstic', 'meowsticcopy2']
  );
  assert.throws(
    () => inspectRawCurrentSet({ id: 'pikachu', member: meowstic }),
    {
      message:
        'In-game sets could not be read. Existing data has been left untouched.',
    }
  );
});

test('invalid registries reject without startup writes', () => {
  const error =
    'In-game sets could not be read. Existing data has been left untouched.';
  const pikachu = (changes) => ({ id: 'pikachu', member: member(changes) });
  const invalid = [
    [pikachu(), pikachu()],
    [{ id: 'unrelated', member: member({ pokemon: 'Garchomp-Mega-Z' }) }],
    [{ id: 'garchompmega', member: member({ pokemon: 'Garchomp-Mega' }) }],
    [pikachu({ moves: ['Protect', 'protect'] })],
    [pikachu({ moves: ['A', 'B', 'C', 'D', 'E'] })],
    Array.from({ length: 1501 }, () => pikachu()),
    [{ id: 'pikachu', member: {} }],
  ];

  for (const sets of invalid) {
    const rawSets = JSON.stringify(sets);
    const store = fakeStorage({
      [currentSetsKey]: rawSets,
    });
    assert.throws(() => readCurrentSets(store.storage), { message: error });
    migrateStoredData(store.storage);
    assert.equal(store.writes, 0);
    assert.equal(store.entries.get(currentSetsKey), rawSets);
  }
});

test('guarded writes roll back only values still owned by the operation', () => {
  const values = { one: 'before-one', two: 'before-two' };
  const before = Object.entries(values).map(([key, raw]) => ({ key, raw }));
  const changes = Object.entries(values).map(([key, raw]) => ({
    key,
    before: raw,
    after: `ours-${key}`,
  }));
  const apply = (target, writes = changes, guard) =>
    applyGuardedStorageWrites(target, before, writes, guard);
  const entries = new Map(Object.entries(values));
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem(key, value) {
      if (key === 'two') {
        entries.set('one', 'newer-sibling-write');
        throw new Error('quota');
      }
      entries.set(key, value);
    },
    removeItem: (key) => entries.delete(key),
  };
  assert.throws(() => apply(storage), { message: 'quota' });
  assert.equal(entries.get('one'), 'newer-sibling-write');
  assert.equal(entries.get('two'), 'before-two');
  assert.throws(() => apply(fakeStorage({ one: 'changed' }).storage), {
    message: /In-game sets changed while syncing/,
  });
  const rollback = fakeStorage({ one: 'before-one', two: 'before-two' });
  assert.throws(
    () =>
      apply(rollback.storage, changes.slice(0, 1), () => {
        if (rollback.entries.get('one') === 'ours-one')
          throw new Error('account changed');
      }),
    { message: 'account changed' }
  );
  assert.equal(rollback.entries.get('one'), 'before-one');
  assert.equal(rollback.entries.get('two'), 'before-two');
});

test('staging batches canonical writes and persists canonical cache ids', () => {
  const aliases = Array.from({ length: 351 }, (_, i) => {
    const suffix = String(i).padStart(3, '0');
    return {
      id: `migration${suffix}megaz`,
      member: member({ pokemon: `Migration${suffix}-Mega-Z` }),
    };
  });
  const startup = fakeStorage({
    [currentSetsKey]: JSON.stringify([
      aliases[0],
      { id: 'pikachu', member: member() },
    ]),
  });
  migrateStoredData(startup.storage);
  const startupWrites = startup.writes;
  assert.deepEqual(
    JSON.parse(startup.entries.get(currentSetsKey)).map(({ id }) => id),
    ['migration000', 'pikachu']
  );
  migrateStoredData(startup.storage);
  assert.equal(startup.writes, startupWrites);

  const remote = readCurrentSetsValue(aliases);
  const stored = {
    setIds: aliases.map(({ id }) => id).sort(),
    entries: aliases,
  };
  const first = stageCurrentSets(remote, remote, stored);
  const writeIds = first.writes.map(({ id }) => id);
  const deferredId = aliases.at(-1).id;
  assert.equal(first.writes.length, 350);
  assert.deepEqual(writeIds, [...writeIds].sort());
  assert.deepEqual(first.pendingIds, [remote.at(-1).id]);
  assert.deepEqual(first.setIds, [...writeIds, deferredId].sort());
  assert.ok(first.writes.every(({ id }) => id === pokemonId(id)));
  const rebased = rebaseStagedCurrentSets(remote, remote, first);
  assert.ok(rebased.base.some(({ id }) => id === deferredId));
  const working = fakeStorage({
    [currentSetsKey]: JSON.stringify(rebased.local),
  });
  assert.ok(
    JSON.parse(working.entries.get(currentSetsKey)).some(
      ({ id }) => id === deferredId
    )
  );
  assert.deepEqual(readCurrentSets(working.storage), remote);

  const owner = 'demo:user';
  const cache = fakeStorage({
    [syncRecordKey(owner)]: syncCacheRecord({
      setsBase: rebased.base,
      setsLocal: rebased.local,
      extraRootField: { preserve: true },
    }),
  });
  const record = readSyncCache(cache.storage, owner);
  assert.deepEqual(record.setsLocal, remote);
  assert.deepEqual(record.rawSetsLocal, rebased.local);
  const written = writeSyncCache(cache.storage, owner, {
    setsBase: null,
    setsLocal: remote,
  });
  const reloaded = readSyncCacheSnapshot(cache.storage, owner).root;
  assert.equal(cache.entries.get(syncRecordKey(owner)), written);
  assert.deepEqual([reloaded.setsBase, reloaded.setsLocal], [null, remote]);
  assert.deepEqual(reloaded.extraRootField, { preserve: true });
  assert.equal(
    composeSyncCache(null, { setsBase: null, setsLocal: remote }),
    JSON.stringify({ setsBase: null, setsLocal: remote })
  );

  const second = stageCurrentSets(
    first.committed,
    readCurrentSets(working.storage),
    {
      setIds: first.setIds,
      entries: [...stored.entries, ...first.writes],
    }
  );
  assert.deepEqual(
    [second.pendingIds, second.writes.map(({ id }) => id), second.setIds],
    [[], [remote.at(-1).id], remote.map(({ id }) => id).sort()]
  );
});

test('rebasing drops a wire alias the member no longer justifies', () => {
  const [base, megaZ] = legacyRegistry();
  const entries = [
    ...Array.from({ length: 350 }, (_, i) => ({
      id: `amigration${String(i).padStart(3, '0')}megaz`,
      member: member({
        pokemon: `AMigration${String(i).padStart(3, '0')}-Mega-Z`,
      }),
    })),
    megaZ,
  ];
  const stored = { setIds: entries.map(({ id }) => id).sort(), entries };
  const remote = readCurrentSetsValue(entries);
  const local = remote.map((entry) => (entry.id === base.id ? base : entry));
  const staged = stageCurrentSets(remote, local, stored);
  assert.deepEqual(staged.pendingIds, ['garchomp']);
  const rebased = rebaseStagedCurrentSets(remote, local, staged);
  assert.deepEqual(readCurrentSetsValue(rebased.local), local);
  assert.deepEqual(
    rebased.local.find(({ id }) => id === base.id),
    base
  );
  assert.deepEqual(
    rebased.base.find(({ id }) => id === megaZ.id),
    megaZ
  );
});

test('cloud decoding resolves aliases and stages one canonical child', () => {
  const originals = legacyRegistry();
  const document = (entry) => ({
    id: entry.id,
    data: entry,
  });
  const decode = (
    listed,
    probes = [],
    setIds = listed.map(({ data }) => data.id)
  ) =>
    decodeCurrentSetCloud(
      inspectCurrentSetCloud(
        {
          schemaVersion: 1,
          setIds: [...setIds].sort(),
          updatedAt: Timestamp.fromMillis(4),
        },
        listed
      ),
      probes
    );
  const [base, megaZ] = originals;
  const aliasOnly = decode([document(megaZ)], [{ id: 'garchomp', data: null }]);
  assert.deepEqual(aliasOnly.canonical, [
    { id: 'garchomp', member: megaZ.member },
  ]);
  assert.deepEqual(aliasOnly.stored.setIds, ['garchompmegaz']);
  const aliasCurrent = readCurrentSetsValue([megaZ]);
  const aliasStage = stageCurrentSets(
    aliasOnly.canonical,
    aliasCurrent,
    aliasOnly.stored
  );
  assert.deepEqual(
    [aliasStage.writes, aliasStage.setIds],
    [aliasCurrent, ['garchomp']]
  );

  const stale = {
    ...base,
    member: { ...base.member, item: 'Choice Scarf' },
  };
  const both = decode([document(stale), document(megaZ)]);
  assert.deepEqual(both.canonical, [{ id: 'garchomp', member: stale.member }]);
  assert.ok(both.stored.entries.some(({ id }) => id === 'garchompmegaz'));
  const desired = [{ id: 'garchomp', member: base.member }];
  const bothStage = stageCurrentSets(both.canonical, desired, both.stored);
  assert.deepEqual(bothStage.writes, desired);
  assert.deepEqual(bothStage.setIds, ['garchomp']);

  const raw = {
    id: 'pikachu',
    member: member({
      nature: 'adamant',
      spread: '32 Spe / 32 Atk / 2 HP',
    }),
  };
  const rawDecoded = decode([document(raw)]);
  assert.equal(rawDecoded.stored.entries[0].member.nature, 'adamant');
  assert.deepEqual(rawDecoded.stored.entries, [raw]);
  const canonicalRaw = [{ id: raw.id, member: canonicalMember(raw.member) }];
  assert.deepEqual(
    stageCurrentSets(rawDecoded.canonical, canonicalRaw, rawDecoded.stored)
      .writes,
    canonicalRaw
  );

  const invalidMember = {
    ...megaZ,
    member: { ...megaZ.member, moves: ['Protect', 'Protect'] },
  };
  const invalid = [
    () => decode([], [], ['garchompmegaz']),
    () => decode([{ id: 'garchomp', data: megaZ }], [], ['garchompmegaz']),
    () => decode([document(invalidMember)]),
    () => decode([document(megaZ)]),
    () => decode([document(megaZ)], [], ['garchompmegaz', 'garchompmegaz']),
    () => decode([document(megaZ)], [{ id: 'garchomp', data: megaZ }]),
    () => decode([document(megaZ)], [{ id: 'pikachu', data: null }]),
    () =>
      decode(
        [document(megaZ)],
        [{ id: 'garchomp', data: { ...base, member: invalidMember.member } }]
      ),
  ];
  for (const run of invalid)
    assert.throws(run, {
      message: /Cloud in-game sets could not be read/,
    });
});

test('sync failure log keeps the newest 20 entries and survives bad storage', () => {
  const target = fakeStorage({ [syncLogKey]: '{' });
  for (let n = 0; n <= 20; n++)
    assert.equal(recordSyncFailure(target.storage, { n }), true);
  const log = readSyncLog(target.storage);
  assert.equal(log.length, 20);
  assert.deepEqual(log[0], { n: 1 });
  assert.deepEqual(log[19], { n: 20 });
  assert.equal(
    recordSyncFailure(
      {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      },
      { n: 0 }
    ),
    false
  );
});

test('sent sync failures leave the upload queue and later ones stay', () => {
  const target = fakeStorage();
  recordSyncFailure(target.storage, { n: 1 });
  recordSyncFailure(target.storage, { n: 1 }, syncOutboxKey);
  recordSyncFailure(target.storage, { n: 2 }, syncOutboxKey);
  const sent = readSyncLog(target.storage, syncOutboxKey);
  assert.deepEqual(sent, [{ n: 1 }, { n: 2 }]);
  recordSyncFailure(target.storage, { n: 3 }, syncOutboxKey);
  assert.equal(dropSentSyncFailures(target.storage, sent), true);
  assert.deepEqual(readSyncLog(target.storage, syncOutboxKey), [{ n: 3 }]);
  assert.deepEqual(readSyncLog(target.storage), [{ n: 1 }]);
  assert.equal(
    dropSentSyncFailures(
      {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      },
      sent
    ),
    false
  );
});

test('sync records read with or without legacy team fields and keep them on rewrite', () => {
  const owner = 'demo:legacy';
  const sets = readCurrentSetsValue([{ id: 'pikachu', member: member() }]);
  const legacyBase = [{ id: 'old', name: 'Old team' }];
  const cache = fakeStorage({
    [syncRecordKey(owner)]: JSON.stringify({
      base: legacyBase,
      local: [],
      setsBase: null,
      setsLocal: sets,
    }),
  });
  const record = readSyncCache(cache.storage, owner);
  assert.deepEqual(record.setsLocal, sets);
  assert.equal(record.setsBase, null);
  assert.equal('base' in record, false);
  writeSyncCache(cache.storage, owner, { setsBase: sets, setsLocal: sets });
  const root = readSyncCacheSnapshot(cache.storage, owner).root;
  assert.deepEqual(root.base, legacyBase);
  assert.deepEqual(root.local, []);
  assert.deepEqual([root.setsBase, root.setsLocal], [sets, sets]);

  const bare = fakeStorage({ [syncRecordKey(owner)]: '{}' });
  assert.deepEqual(readSyncCache(bare.storage, owner).setsLocal, []);
  for (const raw of ['[]', 'null', '"text"', '{']) {
    const broken = fakeStorage({ [syncRecordKey(owner)]: raw });
    assert.throws(() => readSyncCache(broken.storage, owner), {
      message: /Sync cache could not be read/,
    });
  }
  assert.equal(readSyncCache(fakeStorage().storage, owner), null);
});

test('saveSyncRebase writes only the sets and the cache record', () => {
  const owner = 'demo:rebase';
  const sets = readCurrentSetsValue([{ id: 'pikachu', member: member() }]);
  const store = fakeStorage({
    [currentSetsKey]: '[]',
  });
  const next = {
    setsBase: sets,
    setsLocal: sets,
    setsRaw: JSON.stringify(sets),
  };
  const cacheRaw = saveSyncRebase(
    store.storage,
    owner,
    { sets: '[]', cache: null },
    next,
    () => {}
  );
  assert.equal(store.entries.get(currentSetsKey), next.setsRaw);
  assert.equal(store.entries.get(syncRecordKey(owner)), cacheRaw);
  assert.equal(store.writes, 2);
  assert.throws(
    () =>
      saveSyncRebase(
        store.storage,
        owner,
        { sets: '[]', cache: cacheRaw },
        next,
        () => {}
      ),
    { message: /In-game sets changed while syncing/ }
  );
});
