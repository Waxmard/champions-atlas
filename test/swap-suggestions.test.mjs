import assert from 'node:assert/strict';
import test from 'node:test';
import { isMegaSpecies } from '../src/lib/pokemon-names.ts';
import { knownName } from '../src/lib/canonical-names.ts';
import { resolveBattleForm } from '../src/lib/battle-forms.ts';
import {
  memberValidationError,
  parseTeamPaste,
} from '../src/lib/member-validation.ts';
import { catalogSuggestions } from '../src/lib/workbench.ts';
import {
  commonSet,
  pokemonSuggestions,
  SLOT_SUGGESTION_LIMIT,
  swapSuggestions,
} from '../src/lib/swap-suggestions.ts';
import { swapIdeas, swapTargets } from '../src/lib/swap-ideas.ts';
import { rosterSpecies } from '../src/lib/rosters.ts';
import { SPREAD, set, team } from './fixtures/swap.mjs';

const blank = (pokemon) => ({
  pokemon,
  item: null,
  ability: null,
  moves: [],
  nature: null,
  spread: null,
});
const core = () => [set('Sneasler'), set('Kingambit'), set('Gholdengo')];

test('knownName resolves real names and rejects changed unknown ones', () => {
  assert.equal(knownName('item', 'Leftovers'), 'Leftovers');
  assert.equal(knownName('item', 'leftovers'), 'Leftovers');
  assert.equal(knownName('move', 'fakeout'), 'Fake Out');
  assert.equal(knownName('ability', 'grassysurge'), 'Grassy Surge');
  for (const [kind, value] of [
    ['item', 'No Item Info'],
    ['ability', 'Poison Tourch'],
    ['move', 'Last Respect'],
  ])
    assert.equal(knownName(kind, value), undefined);

  const accepted = set('Incineroar', { spread: null });
  const check = (next) =>
    memberValidationError(next, accepted, [], 'structured');
  assert.deepEqual(check({ ...accepted, item: 'asdf' }), {
    field: 'item',
    message: 'Choose a known item.',
  });
  assert.deepEqual(check({ ...accepted, ability: 'asdf' }), {
    field: 'ability',
    message: 'Choose a known ability.',
  });
  assert.deepEqual(check({ ...accepted, moves: ['Protect', 'asdf'] }), {
    field: 'moves',
    message: 'Choose a known move.',
  });
  assert.deepEqual(check({ ...accepted, pokemon: 'asdf' }), {
    field: 'pokemon',
    message: 'Choose a known Pokémon.',
  });
  assert.equal(check({ ...accepted, item: 'leftovers' }), null);
  assert.equal(check({ ...accepted, moves: ['fakeout'] }), null);

  for (const [field, value] of [
    ['item', 'No Item Info'],
    ['ability', 'Poison Tourch'],
  ]) {
    const legacy = { ...accepted, [field]: value };
    assert.equal(
      memberValidationError(legacy, legacy, [], 'structured'),
      null,
      `${value} stays valid when unchanged`
    );
  }
  const legacyMove = { ...accepted, moves: ['Last Respect'] };
  assert.equal(
    memberValidationError(legacyMove, legacyMove, [], 'structured'),
    null
  );
});

test('parseTeamPaste rejects unknown names on new members only', () => {
  const six = (first) =>
    [first, 'Rillaboom', 'Sneasler', 'Kingambit', 'Gholdengo', 'Gardevoir']
      .map((header) => [header, 'Ability: Intimidate', '- Fake Out'].join('\n'))
      .join('\n\n');
  assert.throws(
    () => parseTeamPaste(six('Incineroar @ asdf'), []),
    /Choose a known item/
  );

  const legacy = set('Incineroar', {
    item: 'No Item Info',
    ability: null,
    spread: null,
    moves: ['Fake Out'],
  });
  const [parsed] = parseTeamPaste(six('Incineroar @ No Item Info'), [legacy]);
  assert.equal(parsed.item, 'No Item Info');
  assert.equal(parsed.pokemon, 'Incineroar');
});

test('catalogSuggestions hides items a teammate already holds', () => {
  const rotom = set('Rotom-Wash', {
    item: 'Leftovers',
    ability: 'Levitate',
    nature: 'Modest',
    moves: ['Hydro Pump'],
  });
  const teammate = set('Incineroar', { item: 'Leftovers' });
  const source = team('source', [
    set('Rotom-Wash', { item: 'Leftovers', ability: 'Levitate' }),
    set('Rotom-Wash', { item: 'Leftovers', ability: 'Levitate' }),
  ]);
  const original = { ...rotom, item: 'Life Orb' };
  const suggestions = catalogSuggestions(
    rotom,
    [source],
    'M-C',
    [teammate],
    original
  );
  assert.ok(!suggestions.items.some((entry) => entry.value === 'Leftovers'));
  assert.ok(
    suggestions.items.some(
      (entry) => entry.value === 'Life Orb' && entry.original
    )
  );
  const recorded = { ...rotom, item: 'Leftovers' };
  const held = catalogSuggestions(
    { ...rotom, item: 'Life Orb' },
    [source],
    'M-C',
    [teammate],
    recorded,
    recorded
  );
  assert.ok(!held.items.some((entry) => entry.value === 'Leftovers'));
  assert.equal(held.abilities[0].value, 'Levitate');
  assert.equal(held.abilities[0].original && held.abilities[0].inGame, true);
});

test('catalogSuggestions ranks current usage, merges normalized values, and isolates forms', () => {
  const incineroar = (item, ability = 'Intimidate', moves = ['Fake Out']) => ({
    ...set('Incineroar', { item, ability, moves }),
  });
  const current = team('current', [
    incineroar('Alpha'),
    incineroar('Beta'),
    incineroar('sitrus-berry', 'Blaze', ['Flare Blitz']),
    incineroar('Gamma', '---', ['---']),
  ]);
  current.members[3].spread = '---';
  const historical = team(
    'historical',
    [
      incineroar('Beta'),
      incineroar('Beta'),
      incineroar('Sitrus Berry', 'Intimidate', ['Fake Out']),
      incineroar('---', '---', ['---']),
    ],
    { regulation: 'M-B' }
  );
  const otherForm = team('other-form', [incineroar('Heat item')]);
  otherForm.members[0].pokemon = 'Rotom-Heat';
  const wash = team('wash', [incineroar('Wash item')]);
  wash.members[0].pokemon = 'Rotom-Wash';

  const suggestions = catalogSuggestions(
    blank('Incineroar'),
    [current, historical, otherForm, wash],
    'M-C'
  );
  const counts = (list) =>
    list.map(({ value, currentCount, totalCount }) => ({
      value,
      currentCount,
      totalCount,
    }));
  assert.deepEqual(counts(suggestions.items.slice(0, 4)), [
    { value: 'Beta', currentCount: 1, totalCount: 3 },
    { value: 'sitrus-berry', currentCount: 1, totalCount: 2 },
    { value: 'Alpha', currentCount: 1, totalCount: 1 },
    { value: 'Gamma', currentCount: 1, totalCount: 1 },
  ]);
  assert.ok(
    suggestions.items
      .slice(4)
      .every((option) => !option.totalCount && !option.currentCount)
  );
  assert.deepEqual(counts(suggestions.abilities.slice(0, 2)), [
    { value: 'Intimidate', currentCount: 2, totalCount: 5 },
    { value: 'Blaze', currentCount: 1, totalCount: 1 },
  ]);
  assert.ok(
    suggestions.abilities
      .slice(2)
      .every((option) => !option.totalCount && !option.currentCount)
  );
  assert.deepEqual(counts(suggestions.moves.slice(0, 2)), [
    { value: 'Fake Out', currentCount: 2, totalCount: 5 },
    { value: 'Flare Blitz', currentCount: 1, totalCount: 1 },
  ]);
  assert.ok(
    suggestions.moves
      .slice(2)
      .every((option) => !option.totalCount && !option.currentCount)
  );
  const washItems = catalogSuggestions(
    blank('Rotom-Wash'),
    [otherForm, wash],
    'M-C'
  ).items;
  assert.deepEqual(counts(washItems.slice(0, 1)), [
    { value: 'Wash item', currentCount: 1, totalCount: 1 },
  ]);
  assert.ok(
    washItems
      .slice(1)
      .every((option) => !option.totalCount && !option.currentCount)
  );
});

test('catalogSuggestions adds earlier regulations only below five current sets', () => {
  const incineroars = (id, items, regulation) =>
    team(
      id,
      items.map((item) => set('Incineroar', { item })),
      { regulation }
    );
  const betaTotal = (items) =>
    catalogSuggestions(
      blank('Incineroar'),
      [incineroars('now', items, 'M-C'), incineroars('old', ['Beta'], 'M-B')],
      'M-C'
    ).items.find(({ value }) => value === 'Beta').totalCount;
  assert.equal(betaTotal(['Beta', 'Alpha', 'Gamma', 'Delta']), 2);
  assert.equal(betaTotal(['Beta', 'Alpha', 'Gamma', 'Delta', 'Zeta']), 1);
});

test('suggested sets resolve a Mega stone onto its own form', () => {
  const source = team('mega', [
    set('Sneasler'),
    set('Froslass', {
      item: 'Froslassite',
      ability: 'Snow Cloak',
      moves: ['Shadow Ball'],
    }),
    set('Froslass-Mega', {
      item: 'Froslassite',
      ability: 'Snow Cloak',
      moves: ['Shadow Ball'],
    }),
  ]);
  const [suggestion] = pokemonSuggestions([set('Sneasler')], [source], 'M-C');
  assert.equal(suggestion.pokemon, 'Froslass');
  assert.equal(suggestion.member.item, 'Froslassite');
  assert.equal(resolveBattleForm(suggestion.member).pokemon, 'Froslass-Mega');
});

test('a team fitting more teammates outranks a more common form', () => {
  const teammates = [
    set('Sneasler'),
    set('Kingambit'),
    set('Gholdengo'),
    set('Incineroar'),
    set('Rillaboom'),
  ];
  const wide = team('wide', [
    ...teammates,
    set('Dragonite', { item: 'Life Orb' }),
  ]);
  const narrow = [0, 1, 2].map((_, index) =>
    team(`narrow-${index}`, [
      set('Sneasler'),
      set('Kingambit'),
      set('Gholdengo'),
      set('Gardevoir', { item: 'Life Orb' }),
    ])
  );
  const suggestions = pokemonSuggestions(teammates, [wide, ...narrow], 'M-C');
  assert.equal(suggestions[0].pokemon, 'Dragonite');
  assert.equal(suggestions[0].sharedTeammates, 5);
  assert.equal(suggestions[0].support, 1);
  assert.equal(suggestions[1].pokemon, 'Gardevoir');
  assert.equal(suggestions[1].support, 3);
});

test('support count outranks matching details', () => {
  const teammates = [set('Sneasler'), set('Kingambit'), set('Gholdengo')];
  const detailed = team('detailed', [
    ...teammates,
    set('Froslass', { item: 'Life Orb' }),
  ]);
  const loose = (id) =>
    team(id, [
      set('Sneasler', { item: 'Life Orb' }),
      set('Kingambit', { item: 'Life Orb' }),
      set('Gholdengo', { item: 'Life Orb' }),
      set('Gardevoir', { item: 'Life Orb' }),
    ]);
  const [first, second] = pokemonSuggestions(
    teammates,
    [detailed, loose('loose-a'), loose('loose-b')],
    'M-C'
  );
  assert.equal(first.pokemon, 'Gardevoir');
  assert.equal(first.support, 2);
  assert.equal(first.sharedTeammates, 3);
  assert.equal(second.pokemon, 'Froslass');
  assert.ok(second.matchingDetails > first.matchingDetails);
});

test('teams sharing one complete set produce a consensus suggestion', () => {
  const rillaboom = set('Rillaboom', {
    item: 'Miracle Seed',
    ability: 'Grassy Surge',
    nature: 'Adamant',
    moves: ['Grassy Glide', 'Wood Hammer', 'Fake Out', 'U-turn'],
  });
  const teams = [
    team('a', [...core(), rillaboom]),
    team('b', [...core(), structuredClone(rillaboom)]),
  ];
  const [suggestion] = pokemonSuggestions(core(), teams, 'M-C');
  assert.equal(suggestion.pokemon, 'Rillaboom');
  assert.equal(suggestion.support, 2);
  assert.equal(suggestion.sharedTeammates, 3);
  assert.deepEqual(suggestion.member, rillaboom);
});

test('differing sets assemble the modal item, ability, spread, and moves', () => {
  const rilla = (overrides) =>
    set('Rillaboom', {
      ability: 'Grassy Surge',
      item: 'Miracle Seed',
      nature: 'Adamant',
      moves: ['Grassy Glide', 'Wood Hammer', 'Fake Out', 'U-turn'],
      ...overrides,
    });
  const teams = [
    team('a', [...core(), rilla({})]),
    team('b', [
      ...core(),
      rilla({ moves: ['Grassy Glide', 'Wood Hammer', 'Knock Off', 'Protect'] }),
    ]),
    team('c', [...core(), rilla({ ability: 'Unburden', nature: 'Jolly' })]),
    team('d', [
      ...core(),
      rilla({ item: 'Life Orb', ability: 'Grassy Surge' }),
    ]),
    team('e', [
      ...core(),
      rilla({ item: 'Life Orb', ability: 'Grassy Surge' }),
    ]),
  ];
  const [suggestion] = pokemonSuggestions(core(), teams, 'M-C');
  assert.equal(suggestion.member.item, 'Miracle Seed');
  assert.equal(suggestion.member.ability, 'Grassy Surge');
  assert.equal(suggestion.member.nature, 'Adamant');
  assert.equal(suggestion.member.spread, SPREAD);
  assert.deepEqual(suggestion.member.moves, [
    'Grassy Glide',
    'Wood Hammer',
    'Fake Out',
    'U-turn',
  ]);
});

test('assembly steps past an item another teammate already holds', () => {
  const teammates = [...core(), set('Incineroar', { item: 'Miracle Seed' })];
  const rillaboom = set('Rillaboom', {
    ability: 'Grassy Surge',
    item: 'Miracle Seed',
    moves: ['Grassy Glide'],
  });
  const teams = [
    team('a', [...teammates, rillaboom]),
    team('b', [...teammates, structuredClone(rillaboom)]),
    team('c', [
      ...teammates,
      set('Rillaboom', {
        ability: 'Grassy Surge',
        item: 'Life Orb',
        moves: ['Wood Hammer'],
      }),
    ]),
  ];
  const [suggestion] = pokemonSuggestions(teammates, teams, 'M-C');
  assert.equal(suggestion.member.item, 'Life Orb');

  const held = [...teammates, set('Pikachu', { item: 'Life Orb' })];
  assert.deepEqual(pokemonSuggestions(held, teams, 'M-C'), []);
});

test('pokemonSuggestions offers a third Mega only when searched', () => {
  const megaTeam = team('mega', [
    set('Dragonite-Mega', { item: 'Dragoninite', ability: 'Multiscale' }),
    set('Garchomp-Mega-Z', { item: 'Garchompite Z', ability: 'Rough Skin' }),
    set('Froslass-Mega', { item: 'Froslassite', ability: 'Snow Cloak' }),
    ...core(),
  ]);
  const twoMegas = pokemonSuggestions(
    [
      set('Dragonite-Mega', { item: 'Dragoninite', ability: 'Multiscale' }),
      set('Garchomp-Mega-Z', { item: 'Garchompite Z', ability: 'Rough Skin' }),
    ],
    [megaTeam],
    'M-C'
  );
  assert.ok(twoMegas.length > 0);
  assert.ok(twoMegas.every((suggestion) => !isMegaSpecies(suggestion.pokemon)));
  const searched = pokemonSuggestions(
    [
      set('Dragonite-Mega', { item: 'Dragoninite', ability: 'Multiscale' }),
      set('Garchomp-Mega-Z', { item: 'Garchompite Z', ability: 'Rough Skin' }),
    ],
    [megaTeam],
    'M-C',
    undefined,
    'Froslass'
  );
  assert.ok(
    searched.some((suggestion) => suggestion.pokemon === 'Froslass-Mega')
  );

  const oneMega = pokemonSuggestions(
    [set('Dragonite-Mega', { item: 'Dragoninite', ability: 'Multiscale' })],
    [megaTeam],
    'M-C'
  );
  assert.ok(
    oneMega.some((suggestion) => suggestion.pokemon === 'Froslass-Mega')
  );
});

test('search filters Pokémon before the six-result limit', () => {
  const roster = [
    'Aerodactyl',
    'Archaludon',
    'Dragonite',
    'Froslass',
    'Gardevoir',
    'Gholdengo',
    'Incineroar',
    'Tyranitar',
  ];
  const source = team('many', [
    set('Pikachu'),
    ...roster.map((name) => set(name, { item: 'Life Orb' })),
  ]);
  assert.equal(
    pokemonSuggestions(
      [set('Pikachu')],
      [source],
      'M-C',
      undefined,
      'Tyranitar'
    )[0].pokemon,
    'Tyranitar'
  );
});

test('specific search matches the resolved form and keeps every slot', () => {
  const draft = [
    set('Incineroar'),
    set('Rillaboom'),
    set('Sneasler'),
    set('Kingambit'),
    set('Gholdengo'),
    set('Dragonite'),
  ];
  const one = team('one', [
    set('Incineroar'),
    set('Garchomp', { item: 'Life Orb' }),
  ]);
  const two = team('two', [
    set('Rillaboom'),
    set('Garchomp', { item: 'Sitrus Berry' }),
  ]);
  const both = team('both', [
    set('Incineroar', { item: 'Leftovers' }),
    set('Rillaboom', { item: 'Leftovers' }),
    set('Garchomp', { item: 'Rocky Helmet' }),
  ]);
  const results = swapSuggestions(draft, [one, two, both], 'M-C', 'Garchomp');
  assert.deepEqual(
    results.map(({ slot }) => slot).sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5]
  );
  assert.equal(results[0].slot, 2);
  assert.equal(results[0].sharedTeammates, 2);
  assert.equal(results[0].member.item, 'Rocky Helmet');
  assert.equal(results[3].slot, 5);
  assert.equal(results[4].sharedTeammates, 1);

  assert.deepEqual(swapSuggestions(draft, [one], 'M-C', 'Missing'), []);
  const blank = swapSuggestions(
    draft,
    [
      team('mega-only', [
        set('Froslass', { item: 'Froslassite' }),
        set('Sneasler'),
      ]),
    ],
    'M-C',
    'Froslass'
  );
  assert.deepEqual(
    blank.map(({ slot }) => slot).sort((a, b) => a - b),
    [0, 1, 2, 3, 4, 5]
  );
  assert.ok(
    blank.every(
      ({ member }) => member.item === null && member.moves.length === 0
    )
  );
  assert.equal(
    swapSuggestions(
      draft,
      [
        team('mega-only', [
          set('Froslass', { item: 'Froslassite' }),
          set('Sneasler'),
        ]),
      ],
      'M-C',
      'Froslass-Mega'
    ).length,
    6
  );
});

test('specific search finds the same sets for every spelling of a form', () => {
  const draft = [
    set('Incineroar'),
    set('Rillaboom'),
    set('Sneasler'),
    set('Kingambit'),
    set('Gholdengo'),
    set('Dragonite'),
  ];
  const teams = [
    team('one', [set('Incineroar'), set('Aegislash', { item: 'Life Orb' })]),
    team('two', [
      set('Rillaboom'),
      set('Aegislash-Shield', { item: 'Sitrus Berry' }),
    ]),
  ];
  const plain = swapSuggestions(draft, teams, 'M-C', 'Aegislash');
  assert.ok(plain.length > 0);
  assert.deepEqual(
    swapSuggestions(draft, teams, 'M-C', 'Aegislash-Shield'),
    plain
  );
});

test("swap ideas come from each slot's Pokémon suggestions, close fits first", () => {
  const draft = [
    set('Incineroar'),
    set('Rillaboom'),
    set('Sneasler'),
    set('Kingambit'),
    set('Gholdengo'),
    set('Dragonite'),
  ];
  const strong = team('strong', [
    set('Incineroar', { item: 'Life Orb' }),
    set('Rillaboom', { item: 'Life Orb' }),
    set('Sneasler', { item: 'Life Orb' }),
    set('Garchomp', { item: 'Life Orb' }),
  ]);
  const weak = team('weak', [
    set('Gholdengo', { item: 'Life Orb' }),
    set('Gardevoir', { item: 'Life Orb' }),
  ]);
  const rows = (ideas) =>
    ideas.map(({ pokemon, slot, sharedTeammates }) => [
      pokemon,
      slot,
      sharedTeammates,
    ]);
  const ideas = swapIdeas(draft, [strong, weak], 'M-C');
  assert.deepEqual(rows(ideas), [
    ['Garchomp', 3, 3],
    ['Gardevoir', 0, 1],
  ]);
  for (const idea of ideas) {
    const slotRows = pokemonSuggestions(
      draft.filter((_, index) => index !== idea.slot),
      [strong, weak],
      'M-C',
      draft[idea.slot].pokemon,
      '',
      { limit: SLOT_SUGGESTION_LIMIT }
    );
    assert.deepEqual(
      slotRows.find((row) => row.pokemon === idea.pokemon)?.member,
      idea.member
    );
  }
  assert.deepEqual(rows(swapIdeas(draft, [weak], 'M-C')), [
    ['Gardevoir', 0, 1],
  ]);

  const crowded = [0, 1, 2, 3, 4].map((index) =>
    team(`crowded-${index}`, [
      set('Incineroar', { item: 'Life Orb' }),
      set('Rillaboom', { item: 'Life Orb' }),
      set('Sneasler', { item: 'Life Orb' }),
      set(`Pokemon${index}`),
    ])
  );
  assert.equal(swapIdeas(draft, crowded, 'M-C').length, 0);
});

test('unknown source names are skipped instead of suggested', () => {
  const source = team('typos', [
    ...core(),
    set('Gardevoir', { item: 'No Item Info' }),
    set('Aerodactyl', { moves: ['Last Respect'] }),
    set('Tyranitar', { item: 'Life Orb' }),
  ]);
  const suggestions = pokemonSuggestions(core(), [source], 'M-C');
  assert.deepEqual(
    suggestions.map(({ pokemon }) => pokemon),
    ['Tyranitar']
  );
  for (const { member } of suggestions) {
    assert.ok(!member.item || knownName('item', member.item));
    assert.ok(!member.ability || knownName('ability', member.ability));
    for (const move of member.moves) assert.ok(knownName('move', move));
    assert.equal(resolveBattleForm(member).error, null);
  }
});

test('swap targets list current-regulation forms the team is missing', () => {
  const teams = [
    team('current', [
      set('Sneasler'),
      set('Gardevoir'),
      set('Froslass', { item: 'Froslassite' }),
    ]),
    team(
      'old',
      [
        set('Aerodactyl'),
        set('Tyranitar', { item: 'Tyranitarite' }),
        set('Maushold'),
      ],
      { regulation: 'M-B' }
    ),
  ];
  const oneMega = swapTargets(
    [set('Sneasler'), set('Dragonite', { item: 'Dragoninite' })],
    teams,
    'M-C'
  );
  assert.ok(oneMega.includes('Froslass-Mega'));
  assert.ok(oneMega.includes('Gardevoir'));
  assert.ok(oneMega.includes('Tyranitar-Mega'));
  assert.ok(!oneMega.includes('Maushold'));
  const roster = rosterSpecies('M-C');
  for (const name of roster)
    assert.equal(
      oneMega.includes(name),
      name !== 'Sneasler' && name !== 'Dragonite'
    );
  if (!roster.includes('Aerodactyl'))
    assert.ok(!oneMega.includes('Aerodactyl'));

  const twoMegas = swapTargets(
    [
      set('Dragonite', { item: 'Dragoninite' }),
      set('Garchomp', { item: 'Garchompite Z' }),
    ],
    teams,
    'M-C'
  );
  assert.ok(twoMegas.includes('Gardevoir'));
  assert.ok(twoMegas.includes('Sneasler'));
  assert.ok(twoMegas.includes('Froslass-Mega'));
  for (const name of ['Dragonite', 'Garchomp'])
    assert.ok(!twoMegas.includes(name));
});

test('earlier-regulation teams feed suggestions when the form is legal now', () => {
  const s = (p, item, ability, mv) =>
    set(p, { item, ability, ...(mv ? { moves: [mv] } : {}) });
  const control = team(
    'control',
    [
      s('Pikachu', 'Light Ball', 'Static', 'Volt Switch'),
      set('Rotom-Wash', { ability: 'Levitate', moves: ['Hydro Pump'] }),
      s('Archaludon', 'Assault Vest', 'Stamina', 'Electro Shot'),
      s('Incineroar', 'Safety Goggles', 'Intimidate'),
      s('Rillaboom', 'Miracle Seed', 'Grassy Surge', 'Grassy Glide'),
      s('Gholdengo', 'Choice Specs', 'Good as Gold', 'Make It Rain'),
    ],
    { reports: [{ event: 'Ranked', rank: 'Master Ball 1', sourceUrl: '' }] }
  );
  const old = team(
    'old',
    [
      set('Pikachu'),
      set('Tyranitar', { item: 'Life Orb' }),
      set('Maushold', { item: 'Focus Sash' }),
    ],
    { regulation: 'M-B' }
  );
  const unknown = team(
    'unknown',
    [set('Pikachu'), set('Garchomp', { item: 'Life Orb' })],
    { regulation: 'Unknown' }
  );
  const suggestions = pokemonSuggestions(
    [control.members[0]],
    [control, old, unknown],
    'M-C'
  );
  assert.deepEqual(
    suggestions.map(({ pokemon }) => pokemon),
    [
      'Archaludon',
      'Gholdengo',
      'Incineroar',
      'Rillaboom',
      'Rotom-Wash',
      'Tyranitar',
    ]
  );
  for (const entry of control.members.slice(1))
    assert.deepEqual(
      suggestions.find(({ pokemon }) => pokemon === entry.pokemon)?.member,
      entry
    );

  const swapTeam = team('swap', [
    set('Incineroar', { item: 'Life Orb' }),
    set('Gholdengo', { item: 'Life Orb' }),
  ]);
  const draft = [
    ...control.members.slice(0, 5),
    set('Tyranitar', { item: 'Rocky Helmet' }),
  ];
  const swapped = swapSuggestions(draft, [swapTeam], 'M-C', 'Gholdengo');
  assert.equal(swapped[0].slot, 0);
  assert.equal(swapped[0].member.pokemon, 'Gholdengo');
  assert.equal(swapped[0].member.item, 'Life Orb');
  assert.deepEqual(
    swapped.map(({ slot }) => slot),
    [0, 1, 2, 4, 5, 3]
  );
});

test('swap ideas put the best-backed replacement ahead of the closest team', () => {
  const draft = [
    'Incineroar',
    'Rillaboom',
    'Sneasler',
    'Kingambit',
    'Gholdengo',
    'Dragonite',
  ].map((name) => set(name));
  const champion = [
    { event: 'Champions ranked battles', rank: 'Champion Tier', sourceUrl: '' },
  ];
  const close = team('close', [
    ...draft.slice(0, 5),
    set('Garchomp', { item: 'Life Orb' }),
  ]);
  const backed = ['backed-a', 'backed-b'].map((id) =>
    team(id, [...draft.slice(0, 3), set('Gardevoir', { item: 'Life Orb' })], {
      reports: champion,
    })
  );
  const ideas = swapIdeas(draft, [close, ...backed], 'M-C');
  assert.deepEqual(
    ideas.map(({ pokemon, sharedTeammates, support }) => [
      pokemon,
      sharedTeammates,
      support,
    ]),
    [
      ['Gardevoir', 3, 2],
      ['Garchomp', 5, 0.0078125],
    ]
  );
  assert.equal(new Set(ideas.map(({ slot }) => slot)).size, 2);
});

test('swap ideas keep the best-backed replacement through the per-slot limit', () => {
  const draft = [
    'Incineroar',
    'Rillaboom',
    'Sneasler',
    'Kingambit',
    'Gholdengo',
    'Dragonite',
  ].map((name) => set(name));
  const champion = [
    { event: 'Champions ranked battles', rank: 'Champion Tier', sourceUrl: '' },
  ];
  const closest = [
    ['Garchomp', 5],
    ['Hydreigon', 4],
    ['Amoonguss', 3],
  ].map(([name, slot]) =>
    team(name, [
      ...draft.filter((_, index) => index !== slot),
      set(name, { item: 'Life Orb' }),
    ])
  );
  const backed = ['backed-a', 'backed-b'].map((id) =>
    team(id, [...draft.slice(0, 3), set('Gardevoir', { item: 'Life Orb' })], {
      reports: champion,
    })
  );
  const ideas = swapIdeas(draft, [...closest, ...backed], 'M-C', 1);
  assert.deepEqual(
    ideas.map(({ pokemon }) => pokemon),
    ['Gardevoir']
  );
});

test('teammate fit counts close and loose teams apart, current regulation first', () => {
  const mates = ['Sneasler', 'Kingambit', 'Gholdengo', 'Incineroar'].map(
    (name) => set(name)
  );
  const withSneasler = (id, others, regulation) =>
    team(
      id,
      ['Sneasler', ...others].map((name) => set(name, { item: 'Life Orb' })),
      { regulation }
    );
  const teams = [
    ...[1, 2, 3, 4, 5].map((index) =>
      withSneasler(`now-${index}`, ['Rillaboom'], 'M-C')
    ),
    withSneasler('old-loose', ['Garchomp'], 'M-B'),
    withSneasler('old-close', ['Kingambit', 'Gholdengo', 'Archaludon'], 'M-B'),
  ];
  assert.deepEqual(
    pokemonSuggestions(mates, teams, 'M-C').map(({ pokemon }) => pokemon),
    ['Archaludon', 'Rillaboom']
  );
  const [searched] = pokemonSuggestions(
    mates,
    teams,
    'M-C',
    undefined,
    'Garchomp'
  );
  assert.deepEqual(
    [searched.pokemon, searched.source.id],
    ['Garchomp', 'old-loose']
  );
  const thin = [
    ...teams.slice(0, 4),
    ...[1, 2, 3].map((index) =>
      withSneasler(`old-${index}`, ['Garchomp'], 'M-B')
    ),
  ];
  assert.deepEqual(
    pokemonSuggestions(mates, thin, 'M-C').map(({ pokemon, support }) => [
      pokemon,
      support,
    ]),
    [
      ['Rillaboom', 4],
      ['Garchomp', 1],
    ]
  );
});

test('a Pokémon set comes from current-regulation teams, topped up by earlier ones', () => {
  const garchomps = (item, count, regulation) =>
    Array.from({ length: count }, (_, index) =>
      team(`${item}-${index}`, [set('Garchomp', { item })], { regulation })
    );
  const earlier = garchomps('Choice Scarf', 8, 'M-B');
  for (const current of [5, 4])
    assert.equal(
      commonSet(
        'Garchomp',
        [...garchomps('Life Orb', current, 'M-C'), ...earlier],
        'M-C'
      ).item,
      'Life Orb'
    );
});
