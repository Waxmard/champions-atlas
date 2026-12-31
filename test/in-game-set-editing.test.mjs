import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCurrentSet,
  canAddCopy,
  copiesFor,
  currentSetsKey,
  currentSetsWouldChange,
  hasEverySet,
  prepareCurrentSets,
  readCurrentSets,
  rebaseStagedCurrentSets,
  recordKnownCopies,
  removeCurrentSet,
  reuseCurrentSet,
  saveCurrentSets,
  targetCopy,
  undecidedMembers,
  unrecordedPokemon,
  updateCurrentSet,
} from '../src/lib/current-sets.ts';
import { commonSet } from '../src/lib/swap-suggestions.ts';
import { set, team } from './fixtures/swap.mjs';

const noLongerRecorded =
  'This in-game set is no longer recorded. Close the editor and try again.';

function memoryStorage(entries) {
  let value = JSON.stringify(entries);
  let writes = 0;
  return {
    get writes() {
      return writes;
    },
    get entries() {
      return JSON.parse(value);
    },
    getItem(key) {
      assert.equal(key, currentSetsKey);
      return value;
    },
    setItem(key, next) {
      assert.equal(key, currentSetsKey);
      writes += 1;
      value = next;
    },
  };
}

const weavileIds = [
  'weavile',
  ...[2, 3, 4, 5, 6].map((copy) => `weavilecopy${copy}`),
];
const recorded = (count) =>
  weavileIds.slice(0, count).map((id) => ({ id, member: set('Weavile') }));

test('canAddCopy needs a recorded copy and room for another', () => {
  const other = set('Weavile', { item: 'Focus Sash' });
  assert.equal(canAddCopy(recorded(1), other), true);
  assert.equal(canAddCopy(recorded(1), set('Weavile')), true);
  assert.equal(canAddCopy(recorded(5), other), true);
  assert.equal(canAddCopy([], other), false);
  assert.equal(canAddCopy(recorded(6), other), false);
});

test('addCurrentSet takes the next free copy id', () => {
  const storage = memoryStorage(recorded(1));
  const entry = addCurrentSet(storage, set('Weavile'));
  assert.equal(entry.id, 'weavilecopy2');
  assert.deepEqual(
    storage.entries.map(({ id }) => id),
    ['weavilecopy2', 'weavile']
  );
  assert.equal(readCurrentSets(storage).length, 2);
});

test('addCurrentSet records a first, blank set for an unrecorded Pokémon', () => {
  const storage = memoryStorage(recorded(1));
  const entry = addCurrentSet(storage, {
    pokemon: 'Garchomp',
    item: null,
    ability: null,
    nature: null,
    spread: null,
    moves: [],
  });
  assert.equal(entry.id, 'garchomp');
  const sets = readCurrentSets(storage);
  assert.deepEqual(
    sets.map(({ id }) => id),
    ['garchomp', 'weavile']
  );
  assert.deepEqual(sets[0].member.moves, []);
});

test('addCurrentSet refuses a seventh copy and writes nothing', () => {
  const storage = memoryStorage(recorded(6));
  assert.throws(
    () => addCurrentSet(storage, set('Weavile')),
    new Error('Six copies of this Pokémon are already recorded.')
  );
  assert.equal(storage.writes, 0);
});

test('updateCurrentSet changes only the named copy, even to match a sibling', () => {
  const storage = memoryStorage(recorded(2));
  updateCurrentSet(storage, 'weavilecopy2', set('Weavile', { item: 'New' }));
  assert.deepEqual(
    storage.entries.map(({ member }) => member.item),
    ['New', 'Leftovers']
  );

  updateCurrentSet(storage, 'weavilecopy2', set('Weavile'));
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['weavilecopy2', 'Leftovers'],
      ['weavile', 'Leftovers'],
    ]
  );
});

test('updateCurrentSet rejects unknown ids and other Pokémon without writing', () => {
  const storage = memoryStorage(recorded(2));
  for (const [id, member] of [
    ['weavilecopy3', set('Weavile')],
    ['weavile', set('Ditto')],
  ]) {
    assert.throws(
      () => updateCurrentSet(storage, id, member),
      new Error(noLongerRecorded)
    );
  }
  assert.equal(storage.writes, 0);
});

const twoIncineroars = () =>
  memoryStorage([
    { id: 'weavile', member: set('Weavile') },
    { id: 'incineroar', member: set('Incineroar') },
    {
      id: 'incineroarcopy2',
      member: set('Incineroar', { item: 'Sitrus Berry' }),
    },
  ]);
const playedMembers = [
  set('Weavile', { item: 'Focus Sash' }),
  set('Incineroar', { item: 'Safety Goggles' }),
  set('Ditto'),
];

test('recordKnownCopies writes new and single-copy Pokémon and leaves several-copy Pokémon alone', () => {
  const storage = twoIncineroars();
  const members = playedMembers;
  assert.deepEqual(recordKnownCopies(storage, members), {
    changed: true,
    skipped: 1,
  });
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['weavile', 'Focus Sash'],
      ['ditto', 'Leftovers'],
      ['incineroar', 'Leftovers'],
      ['incineroarcopy2', 'Sitrus Berry'],
    ]
  );
  const writes = storage.writes;
  assert.deepEqual(recordKnownCopies(storage, members), {
    changed: false,
    skipped: 1,
  });
  assert.equal(storage.writes, writes);
});

const recordShown = (storage, shown) =>
  recordKnownCopies(
    storage,
    [playedMembers[1]],
    { incineroar: 'incineroarcopy2' },
    undefined,
    shown
  );

test('recordKnownCopies refuses when the shown copies changed elsewhere', () => {
  for (const change of [
    (storage) => removeCurrentSet(storage, 'incineroarcopy2'),
    (storage) =>
      updateCurrentSet(
        storage,
        'incineroarcopy2',
        set('Incineroar', { item: 'Choice Band' })
      ),
  ]) {
    const storage = twoIncineroars();
    const shown = readCurrentSets(storage);
    change(storage);
    const { entries, writes } = storage;
    assert.throws(
      () => recordShown(storage, shown),
      new Error('In-game sets changed while confirming. Try recording again.')
    );
    assert.deepEqual(storage.entries, entries);
    assert.equal(storage.writes, writes);
  }
});

test('recordKnownCopies ignores changes to Pokémon the shown sets do not concern', () => {
  const storage = twoIncineroars();
  const shown = readCurrentSets(storage);
  updateCurrentSet(storage, 'weavile', set('Weavile', { item: 'Focus Sash' }));
  assert.deepEqual(recordShown(storage, shown), { changed: true, skipped: 0 });
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['incineroarcopy2', 'Safety Goggles'],
      ['weavile', 'Focus Sash'],
      ['incineroar', 'Leftovers'],
    ]
  );
});

test('recordKnownCopies replaces a remembered copy and ignores one that is gone', () => {
  const members = playedMembers;
  const storage = twoIncineroars();
  assert.deepEqual(
    recordKnownCopies(storage, members, { incineroar: 'incineroarcopy2' }),
    { changed: true, skipped: 0 }
  );
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['weavile', 'Focus Sash'],
      ['incineroarcopy2', 'Safety Goggles'],
      ['ditto', 'Leftovers'],
      ['incineroar', 'Leftovers'],
    ]
  );
  const stale = twoIncineroars();
  assert.deepEqual(
    recordKnownCopies(stale, members, { incineroar: 'incineroarcopy9' }),
    { changed: true, skipped: 1 }
  );
  assert.deepEqual(
    stale.entries
      .filter(({ id }) => id.startsWith('incineroar'))
      .map(({ id, member }) => [id, member.item]),
    [
      ['incineroar', 'Leftovers'],
      ['incineroarcopy2', 'Sitrus Berry'],
    ]
  );
});

test('recordKnownCopies replaces the only copy holding an item unless another copy is remembered', () => {
  const oneHeld = () =>
    memoryStorage([
      { id: 'incineroar', member: set('Incineroar', { item: null }) },
      {
        id: 'incineroarcopy2',
        member: set('Incineroar', { item: 'Sitrus Berry' }),
      },
    ]);
  const incineroars = (storage) =>
    storage.entries
      .filter(({ id }) => id.startsWith('incineroar'))
      .map(({ id, member }) => [id, member.item]);

  const storage = oneHeld();
  assert.deepEqual(recordKnownCopies(storage, playedMembers), {
    changed: true,
    skipped: 0,
  });
  assert.deepEqual(incineroars(storage), [
    ['incineroarcopy2', 'Safety Goggles'],
    ['incineroar', null],
  ]);

  const remembered = oneHeld();
  recordKnownCopies(remembered, playedMembers, { incineroar: 'incineroar' });
  assert.deepEqual(incineroars(remembered), [
    ['incineroar', 'Safety Goggles'],
    ['incineroarcopy2', 'Sitrus Berry'],
  ]);
});

test('undecidedMembers names only Pokémon with several copies and no target', () => {
  const blank = { item: null };
  const incineroar = set('Incineroar', { item: 'Safety Goggles' });
  const sets = [
    { id: 'weavile', member: set('Weavile') },
    { id: 'incineroar', member: set('Incineroar', blank) },
    { id: 'incineroarcopy2', member: set('Incineroar', blank) },
  ];
  const members = [set('Weavile', { item: 'Focus Sash' }), incineroar];
  assert.deepEqual(undecidedMembers(sets, members), [incineroar]);
  assert.deepEqual(
    undecidedMembers(sets, members, { incineroar: 'incineroarcopy2' }),
    []
  );
  const oneHeld = sets.with(2, {
    id: 'incineroarcopy2',
    member: set('Incineroar', { item: 'Sitrus Berry' }),
  });
  assert.deepEqual(undecidedMembers(oneHeld, members), []);
});

test('a team that uses another copy records its set there', () => {
  const storage = twoIncineroars();
  const member = set('Incineroar');
  assert.deepEqual(prepareCurrentSets(storage, [member]).conflicts, []);
  assert.deepEqual(
    prepareCurrentSets(storage, [member], { incineroar: 'incineroar' })
      .conflicts,
    []
  );
  assert.deepEqual(
    recordKnownCopies(storage, [member], { incineroar: 'incineroarcopy2' }),
    { changed: true, skipped: 0 }
  );
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.item]),
    [
      ['incineroarcopy2', 'Leftovers'],
      ['weavile', 'Leftovers'],
      ['incineroar', 'Leftovers'],
    ]
  );
  assert.deepEqual(
    recordKnownCopies(twoIncineroars(), [member], {
      incineroar: 'incineroarcopy9',
    }),
    { changed: false, skipped: 0 }
  );

  const { entries } = twoIncineroars();
  assert.equal(currentSetsWouldChange(entries, [member]), false);
  assert.equal(
    currentSetsWouldChange(entries, [member], {
      incineroar: 'incineroarcopy2',
    }),
    true
  );

  const other = set('Incineroar', { item: 'Safety Goggles' });
  assert.equal(targetCopy(entries, other, 'incineroar')?.id, 'incineroar');
  assert.equal(targetCopy(entries, other), undefined);
  const oneHeld = [
    { id: 'incineroar', member: set('Incineroar', { item: null }) },
    entries[2],
  ];
  assert.equal(targetCopy(oneHeld, other)?.id, 'incineroarcopy2');
});

test('commonSet returns the shared catalog set, or null without one', () => {
  const shared = set('Weavile', {
    item: 'Focus Sash',
    ability: 'Pressure',
    nature: 'Jolly',
    moves: ['Fake Out', 'Icicle Crash', 'Knock Off', 'Protect'],
  });
  const teams = [
    team('a', [set('Mewtwo'), shared]),
    team('b', [shared, set('Kingambit')]),
  ];
  assert.deepEqual(commonSet('Weavile', teams, 'M-C'), shared);
  assert.equal(commonSet('Mew', [team('a', [set('Mewtwo')])], 'M-C'), null);
});

test('commonSet finds Mega Floette sets under the Browse name', () => {
  const mega = set('Floette-Eternal-Mega', {
    item: 'Floettite',
    ability: 'Flower Veil',
  });
  const teams = [
    team('a', [mega]),
    team('b', [mega]),
    team('c', [
      set('Floette-Eternal', { item: 'Leftovers', ability: 'Symbiosis' }),
    ]),
  ];
  assert.equal(commonSet('Floette-Eternal', teams, 'M-C').item, 'Floettite');
});

test('in-game sets are stored under the base form and keep their item', () => {
  const storage = memoryStorage([]);
  const tatsugiri = addCurrentSet(
    storage,
    set('Tatsugiri-Droopy-Mega', { item: null })
  );
  assert.equal(tatsugiri.id, 'tatsugiri');
  assert.equal(tatsugiri.member.pokemon, 'Tatsugiri-Droopy');
  assert.equal(tatsugiri.member.item, null);
  const charizard = addCurrentSet(
    storage,
    set('Charizard-Mega-Y', { item: 'Charizardite Y' })
  );
  assert.equal(charizard.member.pokemon, 'Charizard');
  assert.equal(charizard.member.item, 'Charizardite Y');
  assert.equal(
    addCurrentSet(storage, set('Floette-Eternal-Mega')).member.pokemon,
    'Floette-Eternal'
  );
});

test('a Mega team member matches its base-form in-game set', () => {
  const mega = set('Charizard-Mega-Y', { item: 'Charizardite Y' });
  const storage = memoryStorage([]);
  recordKnownCopies(storage, [mega]);
  assert.equal(storage.entries[0].member.pokemon, 'Charizard');
  assert.equal(currentSetsWouldChange(readCurrentSets(storage), [mega]), false);
  assert.equal(
    currentSetsWouldChange(
      readCurrentSets(memoryStorage([{ id: 'charizard', member: mega }])),
      [mega]
    ),
    false
  );
});

test('reusing a whole in-game set keeps the team member Mega name', () => {
  const mega = set('Charizard-Mega-Y', { item: 'Charizardite Y' });
  const saved = set('Charizard', { item: 'Charizardite Y', ability: 'Blaze' });
  const next = reuseCurrentSet(mega, saved, { kind: 'set' });
  assert.equal(next.pokemon, 'Charizard-Mega-Y');
  assert.equal(next.ability, 'Blaze');
});

const curly = set('Tatsugiri', { ability: 'Commander' });
const droopy = { ...curly, pokemon: 'Tatsugiri-Droopy' };
const commanderTeam = [droopy, set('Dondozo')];
const doubles = () => 'doubles';

test('doubles Commander Tatsugiri with Dondozo only uses its own form', () => {
  const sets = [{ id: 'tatsugiri', member: curly }];
  const scope = { members: commanderTeam, format: 'doubles' };
  assert.deepEqual(copiesFor(sets, droopy, scope), []);
  assert.equal(currentSetsWouldChange(sets, [droopy], {}, scope), true);
  const storage = memoryStorage(sets);
  recordKnownCopies(storage, commanderTeam, {}, scope);
  const stored = storage.entries.filter(({ id }) => id.startsWith('tatsugiri'));
  assert.deepEqual(stored, [
    { id: 'tatsugiricopy2', member: droopy },
    { id: 'tatsugiri', member: curly },
  ]);
});

test('the in-game filter asks for the form a Commander Tatsugiri needs', () => {
  const sets = ['Tatsugiri', 'Dondozo', 'Weavile'].map((name) => ({
    id: name.toLowerCase(),
    member: set(name),
  }));
  assert.equal(hasEverySet(sets, commanderTeam, 'doubles'), false);
  assert.equal(hasEverySet(sets, commanderTeam, 'singles'), true);
  const teams = [
    { members: commanderTeam },
    { members: [droopy, set('Weavile')] },
  ];
  assert.deepEqual(unrecordedPokemon(sets, teams, doubles), [
    {
      id: 'tatsugiridroopy',
      name: 'Tatsugiri-Droopy',
      teams: 1,
      form: 'Tatsugiri-Droopy',
    },
  ]);
  const withDroopy = [...sets, { id: 'tatsugiricopy2', member: droopy }];
  assert.equal(hasEverySet(withDroopy, commanderTeam, 'doubles'), true);
  assert.deepEqual(unrecordedPokemon(withDroopy, teams, doubles), []);
  const curlyTeams = [
    { members: [curly, set('Dondozo')] },
    { members: [droopy, set('Weavile')] },
  ];
  assert.deepEqual(unrecordedPokemon(sets.slice(1), curlyTeams, doubles), [
    { id: 'tatsugiri', name: 'Tatsugiri', teams: 2, form: 'Tatsugiri' },
  ]);
});

test('other Tatsugiri teams pool every form', () => {
  const stormDrain = { ...droopy, ability: 'Storm Drain' };
  for (const [member, scope] of [
    [droopy, { members: commanderTeam, format: 'singles' }],
    [droopy, { members: [droopy, set('Weavile')], format: 'doubles' }],
    [stormDrain, { members: [stormDrain, set('Dondozo')], format: 'doubles' }],
  ]) {
    const sets = [
      { id: 'tatsugiri', member: { ...curly, ability: member.ability } },
    ];
    assert.deepEqual(copiesFor(sets, member, scope), sets);
    assert.equal(currentSetsWouldChange(sets, [member], {}, scope), false);
  }
});

const greninja = (ability, overrides = {}) =>
  set('Greninja', { ability, ...overrides });

test('Battle Bond Greninja never uses or replaces another Greninja copy', () => {
  const protean = greninja('Protean');
  const bond = greninja('Battle Bond');
  const sets = [{ id: 'greninja', member: protean }];
  assert.deepEqual(copiesFor(sets, bond), []);
  assert.deepEqual(copiesFor(sets, greninja('Torrent')), sets);
  assert.deepEqual(copiesFor(sets, greninja(null)), sets);
  const storage = memoryStorage(sets);
  recordKnownCopies(storage, [bond]);
  assert.deepEqual(storage.entries, [
    { id: 'greninjacopy2', member: bond },
    { id: 'greninja', member: protean },
  ]);
});

test('a team needs a recorded set for every Pokémon, and the missing ones are counted', () => {
  const sets = [
    { id: 'gengar', member: set('Gengar') },
    { id: 'greninja', member: greninja('Protean') },
  ];
  const mega = set('Gengar-Mega');
  const bond = greninja('Battle Bond');
  assert.equal(hasEverySet(sets, [mega, greninja('Torrent')], 'doubles'), true);
  assert.equal(hasEverySet(sets, [mega, bond], 'doubles'), false);
  assert.equal(hasEverySet(null, [mega], 'doubles'), false);
  assert.deepEqual(
    unrecordedPokemon(
      sets,
      [
        { members: [mega, bond, set('Weavile')] },
        { members: [set('Weavile')] },
      ],
      doubles
    ),
    [
      { id: 'weavile', name: 'Weavile', teams: 2 },
      { id: 'greninjabond', name: 'Greninja-Bond', teams: 1 },
    ]
  );
});

test('Greninja-Bond is stored as Greninja with Battle Bond and matches it', () => {
  const held = { item: 'Greninjite' };
  const bond = set('Greninja-Bond', { ...held, ability: null });
  const storage = memoryStorage([]);
  const { member } = addCurrentSet(storage, bond);
  assert.equal(member.pokemon, 'Greninja');
  assert.equal(member.ability, 'Battle Bond');
  const sets = readCurrentSets(storage);
  const mega = set('Greninja-Mega', { ...held, ability: 'Battle Bond' });
  assert.equal(currentSetsWouldChange(sets, [bond]), false);
  assert.equal(currentSetsWouldChange(sets, [mega]), false);
});

test('recording both Greninja at once stores two copies', () => {
  const storage = memoryStorage([]);
  const members = [greninja('Protean'), greninja('Battle Bond')];
  saveCurrentSets(storage, prepareCurrentSets(storage, members), new Map());
  assert.deepEqual(
    storage.entries.map(({ id, member }) => [id, member.ability]),
    [
      ['greninja', 'Protean'],
      ['greninjacopy2', 'Battle Bond'],
    ]
  );
});

test('a remembered Battle Bond copy is the only one replaced', () => {
  const sets = [
    { id: 'greninja', member: greninja('Battle Bond') },
    { id: 'greninjacopy2', member: greninja('Protean') },
    { id: 'greninjacopy3', member: greninja('Battle Bond') },
  ];
  const storage = memoryStorage(sets);
  const played = greninja('Battle Bond', { item: 'Focus Sash' });
  recordKnownCopies(storage, [played], { greninjabond: 'greninjacopy3' });
  assert.deepEqual(storage.entries, [
    { id: 'greninjacopy3', member: played },
    sets[0],
    sets[1],
  ]);
});

test('commonSet skips sets the caller rejects, even the most common', () => {
  const build = (ability) =>
    greninja(ability, { moves: ['Ice Beam', 'Surf', 'Dark Pulse', 'Protect'] });
  const teams = ['Battle Bond', 'Battle Bond', 'Protean'].map(
    (ability, index) =>
      team(`team-${index}`, [build(ability)], { regulation: 'M-D' })
  );
  const keep = ({ ability }) => ability !== 'Battle Bond';
  assert.equal(commonSet('Greninja', teams, 'M-D').ability, 'Battle Bond');
  assert.equal(commonSet('Greninja', teams, 'M-D', keep).ability, 'Protean');
});

test('updateCurrentSet switches a copy to another form under the same id', () => {
  const storage = memoryStorage([{ id: 'tatsugiri', member: curly }]);
  updateCurrentSet(storage, 'tatsugiri', droopy);
  assert.deepEqual(storage.entries, [{ id: 'tatsugiri', member: droopy }]);
});

test('a sync keeps the local order and puts sets changed elsewhere first', () => {
  const weavile = { id: 'weavile', member: set('Weavile') };
  const incineroar = { id: 'incineroar', member: set('Incineroar') };
  const ditto = { id: 'ditto', member: set('Ditto') };
  const current = [weavile, incineroar, ditto];
  const idsAfterSync = (committed) =>
    rebaseStagedCurrentSets(current, current, {
      committed,
      pendingIds: [],
      setIds: ['ditto', 'incineroar', 'weavile'],
      writes: [],
      wireIds: new Map(),
    }).local.map(({ id }) => id);

  assert.deepEqual(idsAfterSync([ditto, incineroar, weavile]), [
    'weavile',
    'incineroar',
    'ditto',
  ]);
  const changed = {
    id: 'incineroar',
    member: set('Incineroar', { item: 'Choice Band' }),
  };
  assert.deepEqual(idsAfterSync([ditto, changed, weavile]), [
    'incineroar',
    'weavile',
    'ditto',
  ]);
});
