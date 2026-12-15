import assert from 'node:assert/strict';
import test from 'node:test';
import { favoriteMembersFor } from '../src/lib/workbench.ts';
import {
  catalogSpreadSuggestions,
  likelyNature,
  originalSpreadSuggestion,
  spreadChanges,
  standardSpreadSuggestion,
} from '../src/lib/spread-suggestions.ts';
import {
  NATURES,
  inferredNature,
  isCompleteSpread,
  parseChampionsSpread,
  standardSpread,
} from '../src/lib/paste.ts';
import { RECENCY_WINDOW_DAYS } from '../src/lib/recency.ts';

const team = (
  id,
  regulation,
  members,
  publishedAt = '2026-01-01',
  reports = []
) => ({ id, regulation, publishedAt, reports, members });
const member = (pokemon, nature = 'Modest', spread = null, extra = {}) => ({
  pokemon,
  item: null,
  ability: 'Levitate',
  nature,
  spread,
  moves: ['Hydro Pump'],
  ...extra,
});
const raichu = {
  pokemon: 'Raichu',
  item: 'Raichunite Y',
  ability: 'Lightning Rod',
  nature: 'Timid',
  spread: '18 HP / 25 Def / 23 Spe',
  moves: ['Thunderbolt'],
};
const self = member('Rotom-Wash', 'Modest');
const modestSpreads = [
  '31 HP / 4 Def / 31 SpA',
  '30 HP / 5 Def / 31 SpA',
  '29 HP / 6 Def / 31 SpA',
  '28 HP / 7 Def / 31 SpA',
  '27 HP / 8 Def / 31 SpA',
  '26 HP / 9 Def / 31 SpA',
];
const boldSpread = '31 HP / 13 Def / 16 SpD / 6 Spe';
const source = (
  id,
  spread,
  {
    regulation = 'M-C',
    publishedAt = '2026-01-01',
    reports = [],
    teammates = [],
  } = {}
) =>
  team(
    id,
    regulation,
    [member('Rotom-Wash', 'Modest', spread), ...teammates],
    publishedAt,
    reports
  );
const natureCatalog = [
  ...modestSpreads.map((spread, i) => source('modest-' + i, spread)),
  ...Array.from({ length: 3 }, (_, i) =>
    team('timid-common-' + i, 'M-C', [
      member('Rotom-Wash', 'Timid', '31 HP / 4 Def / 30 SpA / 1 Spe'),
    ])
  ),
  ...Array.from({ length: 2 }, (_, i) =>
    team('timid-other-' + i, 'M-C', [
      member('Rotom-Wash', 'Timid', '30 HP / 5 Def / 30 SpA / 1 Spe'),
    ])
  ),
  team('bold', 'M-B', [member('Rotom-Wash', 'Bold', boldSpread)]),
  team('incomplete-bold', 'M-C', [member('Rotom-Wash', 'Bold', '31 HP')]),
  team('other-form', 'M-C', [member('Rotom-Heat', 'Bold', boldSpread)]),
];
const selected = (nature, teams = natureCatalog, limit = 5, teammates = []) =>
  catalogSpreadSuggestions({ ...self, nature }, teams, 'M-C', limit, teammates);
const spreadList = (suggestions) =>
  suggestions.map(({ nature, spread }) => [nature, spread]);
const dayIn = (window, offset = 0) =>
  new Date((window * RECENCY_WINDOW_DAYS + offset) * 86_400_000)
    .toISOString()
    .slice(0, 10);
const W = 740;

test('catalog suggestions are limited to the canonical current Nature', () => {
  const modest = selected('Modest');
  assert.equal(modest.length, 5);
  assert.equal(
    new Set(modest.map(({ nature, spread }) => nature + '|' + spread)).size,
    5
  );
  assert.ok(modest.every(({ nature }) => nature === 'Modest'));
  assert.deepEqual(selected('mOdEsT'), modest);

  assert.deepEqual(selected('Bold'), []);
  const bold = selected('Bold', [
    team('bold', 'M-B', [member('Rotom-Wash', 'Bold', boldSpread)]),
  ]);
  assert.deepEqual(spreadList(bold), [['Bold', boldSpread]]);
  assert.equal(bold[0].currentCount, 0);
  assert.equal(bold[0].totalCount, 1);
});

test('missing or invalid Nature, form, pair, and nonpositive limits return no rows', () => {
  for (const nature of [null, '', 'not-a-nature'])
    assert.deepEqual(selected(nature), []);
  const withoutNature = { ...self };
  delete withoutNature.nature;
  assert.deepEqual(
    catalogSpreadSuggestions(withoutNature, natureCatalog, 'M-C'),
    []
  );
  assert.deepEqual(selected('Careful'), []);
  assert.deepEqual(
    catalogSpreadSuggestions(
      member('Missingno', 'Modest'),
      natureCatalog,
      'M-C'
    ),
    []
  );
  assert.deepEqual(selected('Modest', natureCatalog, 0), []);
  assert.deepEqual(selected('Modest', natureCatalog, -1), []);
});

test('any-nature suggestions list the set nature first, then the rest', () => {
  const natures = (nature) =>
    catalogSpreadSuggestions(
      { ...self, nature },
      natureCatalog,
      'M-C',
      Infinity,
      [],
      undefined,
      true
    ).map((row) => row.nature);
  assert.deepEqual(natures('Modest'), [
    ...Array(6).fill('Modest'),
    'Timid',
    'Timid',
  ]);
  assert.equal(natures(null).length, 8);
});

test('Tatsugiri Megas share spreads across forms', () => {
  const spread = '2 HP / 32 SpA / 32 Spe';
  const mega = { item: 'Tatsugirinite', ability: 'Commander' };
  const catalog = [
    team('stretchy', 'M-C', [
      member('Tatsugiri-Stretchy-Mega', 'Timid', spread, mega),
    ]),
  ];
  const curly = member('Tatsugiri-Curly-Mega', 'Timid', null, mega);
  assert.deepEqual(
    spreadList(catalogSpreadSuggestions(curly, catalog, 'M-C')),
    [['Timid', spread]]
  );
});

test('team overlap and matched details rank the actual source teams', () => {
  const mates = ['Pikachu', 'Gholdengo', 'Incineroar', 'Rillaboom'].map(
    (name) => member(name, 'Bold')
  );
  const champion = source('champion-zero-overlap', modestSpreads[0], {
    reports: [
      {
        event: 'Champions ranked battles',
        rank: 'Champion Tier',
        sourceUrl: '',
      },
    ],
  });
  const order = (shared) =>
    catalogSpreadSuggestions(
      self,
      [
        champion,
        source('overlap', modestSpreads[1], {
          teammates: mates.slice(0, shared),
        }),
      ],
      'M-C',
      5,
      mates
    ).map(({ spread }) => spread);
  assert.deepEqual(order(4), [modestSpreads[1], modestSpreads[0]]);
  assert.deepEqual(order(3), [modestSpreads[0], modestSpreads[1]]);

  const detailed = member('Pikachu', 'Timid', '31 HP / 31 Atk / 4 Spe', {
    item: 'Light Ball',
    ability: 'Static',
    moves: ['Protect', 'Fake Out'],
  });
  const sparse = member('Pikachu', 'Bold', null, {
    item: 'Choice Scarf',
    ability: 'Lightning Rod',
    moves: ['Thunderbolt'],
  });
  const detailTeams = [
    source('a-sparse', modestSpreads[0], { teammates: [sparse] }),
    source('z-detailed', modestSpreads[1], { teammates: [detailed] }),
  ];
  assert.deepEqual(
    spreadList(
      catalogSpreadSuggestions(self, detailTeams, 'M-C', 5, [detailed])
    ),
    [
      ['Modest', modestSpreads[1]],
      ['Modest', modestSpreads[0]],
    ]
  );
  const matchingRoster = member('Pikachu', null, null, {
    ability: null,
    moves: [],
  });
  const matchingSourceMember = member('Pikachu', 'Hardy', null, {
    ability: null,
    moves: [],
  });
  const comparedSources = [
    source('a-weak-first', modestSpreads[0], {
      teammates: [matchingSourceMember],
    }),
    source('z-best-fit', modestSpreads[0], {
      reports: [
        {
          event: 'Champions ranked battles',
          rank: 'Champion Tier',
          sourceUrl: '',
        },
      ],
      teammates: [matchingSourceMember],
    }),
    source('b-peer', modestSpreads[1], {
      reports: [
        {
          event: 'Champions ranked battles',
          rank: 'Master Ball Rank 1',
          sourceUrl: '',
        },
      ],
      teammates: [matchingSourceMember],
    }),
  ];
  assert.deepEqual(
    spreadList(
      catalogSpreadSuggestions(self, comparedSources, 'M-C', 5, [
        matchingRoster,
      ])
    ),
    [
      ['Modest', modestSpreads[0]],
      ['Modest', modestSpreads[1]],
    ]
  );
});

test('result evidence outranks pair frequency when team fit is equal', () => {
  const champion = source('z-champion', modestSpreads[0], {
    reports: [
      {
        event: 'Champions ranked battles',
        rank: 'Champion Tier',
        sourceUrl: '',
      },
    ],
  });
  const noResults = Array.from({ length: 4 }, (_, i) =>
    source('a-no-result-' + i, modestSpreads[1])
  );
  assert.deepEqual(
    spreadList(catalogSpreadSuggestions(self, [champion, ...noResults], 'M-C')),
    [
      ['Modest', modestSpreads[0]],
      ['Modest', modestSpreads[1]],
    ]
  );
});

test('roster-specific ordering does not contaminate the shared catalog cache', () => {
  const pikachu = member('Pikachu', null);
  const gholdengo = member('Gholdengo', null);
  const catalog = [
    source('pikachu-source', modestSpreads[0], { teammates: [pikachu] }),
    source('gholdengo-source', modestSpreads[1], { teammates: [gholdengo] }),
  ];
  const forPikachu = () =>
    catalogSpreadSuggestions(self, catalog, 'M-C', 5, [pikachu]).map(
      ({ spread }) => spread
    );
  const forGholdengo = catalogSpreadSuggestions(self, catalog, 'M-C', 5, [
    gholdengo,
  ]).map(({ spread }) => spread);
  const firstPikachu = forPikachu();
  assert.deepEqual(firstPikachu, [modestSpreads[0], modestSpreads[1]]);
  assert.deepEqual(forGholdengo, [modestSpreads[1], modestSpreads[0]]);
  assert.deepEqual(forPikachu(), firstPikachu);
  assert.equal(catalogSpreadSuggestions(self, catalog, 'M-C', 5, []).length, 2);
});

test('current and total observations break ties before source date and ID', () => {
  const catalog = [
    source('b-total-rich', modestSpreads[0], { publishedAt: '2026-01-02' }),
    ...Array.from({ length: 3 }, (_, i) =>
      source('old-total-rich-' + i, modestSpreads[0], { regulation: 'M-B' })
    ),
    source('c-current-rich-1', modestSpreads[1], {
      publishedAt: '2026-01-01',
    }),
    source('c-current-rich-2', modestSpreads[1], {
      publishedAt: '2026-01-01',
    }),
    source('a-total-poor', modestSpreads[2], { publishedAt: '2026-01-03' }),
    source('old-total-poor', modestSpreads[2], { regulation: 'M-B' }),
  ];
  const results = catalogSpreadSuggestions(self, catalog, 'M-C');
  assert.deepEqual(
    results.map(({ spread, currentCount, totalCount }) => ({
      spread,
      currentCount,
      totalCount,
    })),
    [
      { spread: modestSpreads[1], currentCount: 2, totalCount: 2 },
      { spread: modestSpreads[0], currentCount: 1, totalCount: 4 },
      { spread: modestSpreads[2], currentCount: 1, totalCount: 2 },
    ]
  );
});

test('recency-weighted frequency breaks ties between equally recent sources', () => {
  const catalog = [
    source('x-new', modestSpreads[0], { publishedAt: dayIn(W) }),
    source('x-old-1', modestSpreads[0], { publishedAt: dayIn(W - 2) }),
    source('x-old-2', modestSpreads[0], { publishedAt: dayIn(W - 2) }),
    source('y-new-1', modestSpreads[1], { publishedAt: dayIn(W) }),
    source('y-new-2', modestSpreads[1], { publishedAt: dayIn(W) }),
  ];
  assert.deepEqual(spreadList(catalogSpreadSuggestions(self, catalog, 'M-C')), [
    ['Modest', modestSpreads[1]],
    ['Modest', modestSpreads[0]],
  ]);
});

test('result-weighted frequency breaks ties between equally placed sources', () => {
  const ranked = (rank) => [
    { event: 'Champions ranked battles', rank, sourceUrl: '' },
  ];
  const catalog = [
    source('x-tier', modestSpreads[0], { reports: ranked('Champion Tier') }),
    source('x-none-1', modestSpreads[0]),
    source('x-none-2', modestSpreads[0]),
    source('y-tier', modestSpreads[1], { reports: ranked('Champion Tier') }),
    source('y-mb2', modestSpreads[1], { reports: ranked('Master Ball 2') }),
  ];
  assert.deepEqual(spreadList(catalogSpreadSuggestions(self, catalog, 'M-C')), [
    ['Modest', modestSpreads[1]],
    ['Modest', modestSpreads[0]],
  ]);
});

test('sets holding the same item vote before the overall count', () => {
  const holding = (id, spread, item) =>
    team(id, 'M-C', [member('Rotom-Wash', 'Modest', spread, { item })]);
  const catalog = [
    holding('specs', modestSpreads[0], 'Choice Specs'),
    holding('berry-1', modestSpreads[1], 'Sitrus Berry'),
    holding('berry-2', modestSpreads[1], 'Sitrus Berry'),
  ];
  const top = (item) =>
    catalogSpreadSuggestions({ ...self, item }, catalog, 'M-C')[0].spread;
  assert.equal(top('choice specs'), modestSpreads[0]);
  assert.equal(top('Sitrus Berry'), modestSpreads[1]);
  assert.equal(top(null), modestSpreads[1]);
});

test('catalog spreads aggregate current-regulation observations for the selected nature', () => {
  const catalog = [
    team('cur-1', 'M-C', [
      { ...raichu, spread: '18 HP / 25 Def / 23 Spe', nature: 'Timid' },
    ]),
    team('cur-2', 'M-C', [
      { ...raichu, spread: '18 HP / 25 Def / 23 Spe', nature: 'Timid' },
    ]),
    team('old-1', 'M-B', [
      { ...raichu, spread: '4 HP / 30 Atk / 32 Spe', nature: 'Adamant' },
    ]),
    team('old-2', 'M-B', [
      { ...raichu, spread: '4 HP / 30 Atk / 32 Spe', nature: 'Adamant' },
    ]),
    team('old-3', 'M-B', [
      { ...raichu, spread: '4 HP / 30 Atk / 32 Spe', nature: 'Adamant' },
    ]),
    team('other-form', 'M-C', [
      {
        ...raichu,
        pokemon: 'Pikachu',
        item: null,
        nature: 'Timid',
        spread: '32 HP / 32 SpA / 2 Spe',
      },
    ]),
    team('incomplete', 'M-C', [
      { ...raichu, spread: '32 HP', nature: 'Timid' },
    ]),
  ];
  const results = catalogSpreadSuggestions(raichu, catalog, 'M-C');
  assert.deepEqual(
    results.map(({ nature, spread, currentCount, totalCount }) => ({
      nature,
      spread,
      currentCount,
      totalCount,
    })),
    [
      {
        nature: 'Timid',
        spread: '18 HP / 25 Def / 23 Spe',
        currentCount: 2,
        totalCount: 2,
      },
    ]
  );
  assert.deepEqual(
    catalogSpreadSuggestions(
      { ...raichu, pokemon: 'Missingno' },
      catalog,
      'M-C'
    ),
    []
  );
});

test('own spreads keep the original nature and spread even when already used', () => {
  const original = originalSpreadSuggestion(raichu, raichu);
  assert.deepEqual(original, {
    spread: '18 HP / 25 Def / 23 Spe',
    nature: 'Timid',
    original: true,
  });
  assert.ok(
    originalSpreadSuggestion({ ...raichu, pokemon: 'Raichu-Mega-Y' }, raichu)
  );
});

test('catalog spreads original recommendations require complete standard sets and valid equal forms', () => {
  for (const original of [
    { ...raichu, spread: '32 HP' },
    { ...raichu, spread: '18 HP / 25 Def / 22 Spe' },
    { ...raichu, nature: 'Legacy' },
    { ...raichu, nature: null },
    { ...raichu, item: null },
    { ...raichu, pokemon: 'Raichu-Mega-X' },
    { ...raichu, pokemon: 'Raichu-Mega-Y', item: 'Raichunite X' },
    { ...raichu, pokemon: 'Unknown' },
  ])
    assert.equal(originalSpreadSuggestion(raichu, original), undefined);
  assert.equal(
    originalSpreadSuggestion(raichu, { ...raichu, nature: 'Adamant' }),
    undefined
  );
  for (const nature of [null, 'Legacy'])
    assert.equal(
      originalSpreadSuggestion({ ...raichu, nature }, raichu),
      undefined
    );
  assert.equal(
    originalSpreadSuggestion({ ...raichu, nature: 'tImId' }, raichu).nature,
    'Timid'
  );
  assert.equal(
    originalSpreadSuggestion(
      { ...raichu, pokemon: 'Unknown' },
      { ...raichu, pokemon: 'Unknown' }
    ),
    undefined
  );
  assert.equal(
    originalSpreadSuggestion(
      { ...raichu, pokemon: 'Raichu-Mega-Y', item: 'Raichunite X' },
      raichu
    ),
    undefined
  );
});

test('catalog paging budget absorbs a duplicate source row at the batch boundary', () => {
  const saved = member('Rotom-Wash', 'Modest', modestSpreads[4]);
  const original = originalSpreadSuggestion(self, saved);
  assert.equal(original?.original, true);
  const rows = [original];
  const visibleCatalogCount = 5;
  const revealed = '25 HP / 10 Def / 31 SpA';
  const catalog = [
    ...modestSpreads.map((spread, i) => source('batch-' + i, spread)),
    source('batch-6', revealed),
  ];
  const page = catalogSpreadSuggestions(
    self,
    catalog,
    'M-C',
    visibleCatalogCount + rows.length + 1
  );
  assert.equal(page.length, visibleCatalogCount + rows.length + 1);
  assert.deepEqual(spreadList(page), [
    ...modestSpreads.map((spread) => ['Modest', spread]),
    ['Modest', revealed],
  ]);
  const key = ({ nature, spread }) => nature + '|' + spread;
  const rowKeys = new Set(rows.map(key));
  const fresh = page.filter((option) => !rowKeys.has(key(option)));
  assert.equal(fresh.length, visibleCatalogCount + 1);
  assert.equal(fresh.at(-1)?.spread, revealed);

  const shortfall = catalogSpreadSuggestions(
    self,
    catalog,
    'M-C',
    visibleCatalogCount + rows.length
  );
  const shown = shortfall.filter((option) => !rowKeys.has(key(option)));
  assert.equal(shortfall.length, visibleCatalogCount + rows.length);
  assert.equal(shown.length, visibleCatalogCount);
  assert.ok(shown.every(({ spread }) => spread !== revealed));
});

test('Favorite teams produce distinct spread suggestions in fit+order sequence', () => {
  const fav1 = {
    id: 'fav-1',
    name: 'Fav 1',
    members: [member('Rotom-Wash', 'Modest', modestSpreads[0])],
  };
  const fav2 = {
    id: 'fav-2',
    name: 'Fav 2',
    members: [
      member('Rotom-Wash', 'Modest', modestSpreads[1]),
      member('Incineroar'),
    ],
  };
  const entries = favoriteMembersFor(
    self,
    [fav1, fav2],
    [member('Incineroar')]
  );
  const spreads = entries
    .map(({ member: m }) => originalSpreadSuggestion(self, m))
    .filter(Boolean);
  assert.deepEqual(
    spreads.map((s) => s.spread),
    [modestSpreads[1], modestSpreads[0]]
  );
});

const championTier = [
  { event: 'Champions ranked battles', rank: 'Champion Tier', sourceUrl: '' },
];
const ladderOf = (spreads, regulation = 'M-C') => ({
  regulation,
  spreads: { rotomwash: { Modest: spreads } },
});

test('ladder shares join the overall vote and add spreads no team recorded', () => {
  const champion = source('champion', modestSpreads[0], {
    reports: championTier,
  });
  const plain = source('plain', modestSpreads[1]);
  const shares = { [modestSpreads[2]]: 0.4, [modestSpreads[1]]: 0.05 };
  const rows = (teams, ladder, nature = 'Modest') =>
    catalogSpreadSuggestions({ ...self, nature }, teams, 'M-C', 5, [], ladder);
  assert.deepEqual(rows([champion, plain], ladderOf(shares)), [
    {
      spread: modestSpreads[0],
      nature: 'Modest',
      currentCount: 1,
      totalCount: 1,
    },
    {
      spread: modestSpreads[2],
      nature: 'Modest',
      currentCount: 0,
      totalCount: 0,
    },
    {
      spread: modestSpreads[1],
      nature: 'Modest',
      currentCount: 1,
      totalCount: 1,
    },
  ]);
  assert.deepEqual(spreadList(rows([], ladderOf(shares))), [
    ['Modest', modestSpreads[2]],
    ['Modest', modestSpreads[1]],
  ]);
  assert.deepEqual(rows([], ladderOf(shares), 'Bold'), []);
  assert.deepEqual(
    rows([champion, plain], ladderOf(shares, 'M-D')),
    rows([champion, plain])
  );
  assert.deepEqual(
    spreadList(rows([champion, plain], ladderOf(shares, 'M-B'))),
    [
      ['Modest', modestSpreads[0]],
      ['Modest', modestSpreads[2]],
      ['Modest', modestSpreads[1]],
    ]
  );
  const current = (teams, ladder) =>
    catalogSpreadSuggestions(self, teams, 'M-D', 5, [], ladder);
  const mdTeams = [
    source('champion', modestSpreads[0], {
      regulation: 'M-D',
      reports: championTier,
    }),
    source('plain', modestSpreads[1], { regulation: 'M-D' }),
  ];
  assert.deepEqual(spreadList(current(mdTeams, ladderOf(shares))), [
    ['Modest', modestSpreads[0]],
    ['Modest', modestSpreads[2]],
    ['Modest', modestSpreads[1]],
  ]);
  assert.deepEqual(spreadList(current(mdTeams, ladderOf(shares, 'M-B'))), [
    ['Modest', modestSpreads[0]],
    ['Modest', modestSpreads[2]],
    ['Modest', modestSpreads[1]],
  ]);
  const held = source('held', modestSpreads[1]);
  held.members[0].item = 'Leftovers';
  assert.deepEqual(
    spreadList(
      catalogSpreadSuggestions(
        { ...self, item: 'Leftovers' },
        [champion, held],
        'M-C',
        5,
        [],
        ladderOf({ [modestSpreads[2]]: 0.9 })
      )
    ),
    [
      ['Modest', modestSpreads[1]],
      ['Modest', modestSpreads[0]],
      ['Modest', modestSpreads[2]],
    ]
  );
});

test('a Mega form ranks by the overall vote because every set holds its stone', () => {
  const mega = (id, spread, reports = []) =>
    team(
      id,
      'M-C',
      [
        member('Swampert', 'Adamant', spread, {
          item: 'Swampertite',
          ability: 'Torrent',
        }),
      ],
      '2026-01-01',
      reports
    );
  const fast = '2 HP / 32 Atk / 32 Spe';
  const bulky = '32 HP / 16 Atk / 5 Def / 13 Spe';
  const odd = '18 HP / 30 Atk / 18 Spe';
  const teams = [mega('top', fast, championTier), mega('plain', odd)];
  assert.deepEqual(
    spreadList(
      catalogSpreadSuggestions(teams[0].members[0], teams, 'M-C', 5, [], {
        regulation: 'M-C',
        spreads: { swampertmega: { Adamant: { [bulky]: 0.4 } } },
      })
    ),
    [
      ['Adamant', fast],
      ['Adamant', bulky],
      ['Adamant', odd],
    ]
  );
});

test('the standard spread follows the Nature and the base Speed', () => {
  const swampert = { atk: 110, spa: 85, spe: 60 };
  const weavile = { atk: 120, spa: 45, spe: 125 };
  const cases = [
    ['Adamant', swampert, '32 HP / 32 Atk / 2 Def'],
    ['Adamant', { ...swampert, spe: 70 }, '2 HP / 32 Atk / 32 Spe'],
    ['Modest', weavile, '2 HP / 32 SpA / 32 Spe'],
    ['Jolly', swampert, '2 HP / 32 Atk / 32 Spe'],
    ['Timid', swampert, '2 HP / 32 SpA / 32 Spe'],
    ['Brave', weavile, '32 HP / 32 Atk / 2 Def'],
    ['Bold', weavile, '32 HP / 32 Def / 2 SpD'],
    ['Careful', weavile, '32 HP / 2 Def / 32 SpD'],
    ['Hasty', { atk: 80, spa: 100, spe: 40 }, '2 HP / 32 SpA / 32 Spe'],
    ['Hardy', swampert, '32 HP / 32 Atk / 2 Def'],
  ];
  for (const [nature, base, spread] of cases)
    assert.equal(standardSpread(nature, base), spread, nature);
  for (const nature of NATURES)
    for (const base of [swampert, weavile])
      assert.ok(
        isCompleteSpread(parseChampionsSpread(standardSpread(nature, base))),
        nature
      );
  assert.deepEqual(
    standardSpreadSuggestion(member('Swampert', 'adamant', null)),
    {
      spread: '32 HP / 32 Atk / 2 Def',
      nature: 'Adamant',
      inferred: true,
    }
  );
  assert.equal(standardSpreadSuggestion(member('Swampert', null)), undefined);
  assert.equal(
    standardSpreadSuggestion(member('Missingno', 'Adamant')),
    undefined
  );
});

test('inferredNature picks the offense and speed nature from base stats', () => {
  assert.equal(inferredNature({ atk: 100, spa: 50, spe: 70 }), 'Jolly');
  assert.equal(inferredNature({ atk: 50, spa: 100, spe: 70 }), 'Timid');
  assert.equal(inferredNature({ atk: 100, spa: 50, spe: 69 }), 'Adamant');
  assert.equal(inferredNature({ atk: 50, spa: 100, spe: 69 }), 'Modest');
});

test('likelyNature prefers the catalog, then the ladder, then base stats', () => {
  const bare = member('Rotom-Wash', null);
  const ladder = ladderOf({ [modestSpreads[0]]: 0.3 });
  const catalog = [
    ...modestSpreads.slice(0, 2).map((spread, i) => source('m-' + i, spread)),
    ...Array.from({ length: 3 }, (_, i) =>
      team('bold-' + i, 'M-C', [member('Rotom-Wash', 'Bold', boldSpread)])
    ),
  ];
  assert.equal(likelyNature(bare, catalog, 'M-C', ladder), 'Bold');
  assert.equal(likelyNature(bare, [], 'M-C', ladder), 'Modest');
  assert.equal(
    likelyNature(bare, [], 'M-C', ladderOf({ [modestSpreads[0]]: 0.3 }, 'M-B')),
    'Modest'
  );
  assert.equal(
    likelyNature(bare, [], 'M-C', ladderOf({ [modestSpreads[0]]: 0.3 }, 'M-D')),
    'Timid'
  );
  assert.equal(likelyNature(bare, [], 'M-C'), 'Timid');
  assert.equal(
    likelyNature(member('Missingno', null), catalog, 'M-C'),
    undefined
  );
});

test('earlier-regulation spreads fill in until five current ones exist', () => {
  const earlier = [
    ...Array.from({ length: 3 }, (_, i) =>
      source('b-' + i, modestSpreads[0], { regulation: 'M-B' })
    ),
    source('b-other', modestSpreads[1], { regulation: 'M-B' }),
  ];
  const run = (teams) =>
    spreadList(catalogSpreadSuggestions(self, teams, 'M-C')).map(
      ([, spread]) => spread
    );
  assert.deepEqual(run(earlier), [modestSpreads[0], modestSpreads[1]]);
  assert.equal(
    likelyNature(member('Rotom-Wash', null), earlier, 'M-C'),
    'Modest'
  );
  const full = [
    ...earlier,
    ...Array.from({ length: 5 }, (_, i) =>
      source('c-' + i, modestSpreads[2], { regulation: 'M-C' })
    ),
  ];
  assert.deepEqual(run(full), [modestSpreads[2]]);
});

test('spread changes compare a row with the current spread', () => {
  const current = '31 HP / 23 Def / 12 SpD';
  const cases = [
    [current, current, []],
    [
      '32 HP / 22 Def / 11 SpA / 1 SpD',
      current,
      ['Hits harder', 'Less special bulk'],
    ],
    ['32 HP / 23 Def / 11 SpD', current, ['About the same']],
    [
      '32 HP / 32 Def / 2 SpD',
      current,
      ['More physical bulk', 'Less special bulk'],
    ],
    ['2 HP / 32 SpA / 32 Spe', current, ['Hits harder', 'Faster', 'Less bulk']],
    ['32 HP / 32 SpA / 2 Def', '2 HP / 32 SpA / 32 Spe', ['Bulkier', 'Slower']],
    ['3 HP / 32 SpA / 31 Spe', '2 HP / 32 SpA / 32 Spe', ['Slower']],
    [
      '32 HP / 20 Atk / 14 Def',
      '32 HP / 32 Atk / 2 Def',
      ['More physical bulk', 'Less damage'],
    ],
    ['2 HP / 32 SpA / 32 Spe', null, ['Hits hard', 'Fast']],
    ['32 HP / 32 Atk / 2 Def', '', ['Hits hard', 'Bulky']],
    ['32 HP / 32 Def / 2 SpD', '32 HP', ['Bulky']],
    ['not a spread', current, []],
  ];
  for (const [spread, from, expected] of cases)
    assert.deepEqual(
      spreadChanges(spread, from),
      expected,
      `${spread} from ${from}`
    );
});
