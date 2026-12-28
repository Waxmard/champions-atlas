import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ladderOverdue,
  previousMonth,
  reducePartners,
  reduceSpreads,
  reduceUsage,
} from '../scripts/sync-ladder.mjs';
import {
  parsePikalyticsIndex,
  parsePikalyticsPage,
  usageOverdue,
} from '../scripts/sync-pikalytics.mjs';
import {
  ladderScore,
  ladderSpreadShares,
  usageRows,
} from '../src/lib/ladder.ts';
import { fallsBackTo } from '../src/lib/rosters.ts';
import { swapIdeas } from '../src/lib/swap-ideas.ts';
import { pokemonSuggestions } from '../src/lib/swap-suggestions.ts';
import { set, team } from './fixtures/swap.mjs';

const draft = [
  'Incineroar',
  'Rillaboom',
  'Sneasler',
  'Kingambit',
  'Gholdengo',
  'Dragonite',
].map((pokemon) => set(pokemon));

test('ladder files reduce to per-form teammate shares', () => {
  assert.deepEqual(
    reducePartners({
      Aegislash: {
        Abilities: { 'Stance Change': 30, Other: 20 },
        Teammates: { Rillaboom: 25, 'Raichu-Mega-Y': 5, Pikachu: 0.5 },
      },
      Unused: { Abilities: {}, Teammates: { Rillaboom: 1 } },
    }),
    { aegislashshield: { rillaboom: 0.5, raichumegay: 0.1 } }
  );
});

test('ladder files reduce to item, ability and move shares with Megas folded into the base species', () => {
  assert.deepEqual(
    reduceUsage({
      Garchomp: {
        Abilities: { roughskin: 60 },
        Items: { choicescarf: 30, lifeorb: 29, nothing: 1 },
        Moves: { earthquake: 60, protect: 30, '': 5 },
      },
      'Garchomp-Mega-Z': {
        Abilities: { levitate: 40 },
        Items: { garchompitez: 40 },
        Moves: { earthquake: 40, dragonclaw: 1 },
      },
      Unused: { Abilities: {}, Items: { lifeorb: 1 } },
    }),
    {
      garchomp: {
        items: { choicescarf: 0.3, lifeorb: 0.29, garchompitez: 0.4 },
        abilities: { roughskin: 1 },
        moves: { earthquake: 1, protect: 0.3 },
      },
    }
  );
});

test('Pikalytics pages reduce to shares of 2% or more and skip unreadable numbers', () => {
  const page = [
    '## Common Moves',
    '- **Draco Meteor**: 41.373%',
    '- **Icy Wind**: 1.9%',
    '',
    '## Common Abilities',
    '- **Levitate**: 86.047%',
    '',
    '## Common Items',
    '- **Latiosite**: 87.248%',
    '- **Life Orb**: 8.054%',
    '',
    '## Common Teammates',
    '- **Heatran**: 44.192%',
  ].join('\n');
  assert.deepEqual(parsePikalyticsPage(page), {
    items: { latiosite: 0.872, lifeorb: 0.081 },
    abilities: { levitate: 0.86 },
    moves: { dracometeor: 0.414 },
  });
  assert.equal(
    parsePikalyticsPage('## Common Items\n- **Latiosite**: undefined%\n'),
    undefined
  );
  const moves = ['Grassy Glide', 'Fake Out', 'Wood Hammer', 'High Horsepower'];
  assert.deepEqual(
    parsePikalyticsPage(
      [
        page,
        '',
        '### Build 1: 1175 of 2126 teams (55.3%)',
        '',
        '- **Item**: Assault Vest',
        '- **Ability**: Grassy Surge',
        `- **Moves**: ${moves.join(', ')}`,
      ].join('\n')
    ).builds,
    [{ share: 0.553, item: 'Assault Vest', ability: 'Grassy Surge', moves }]
  );
  const indeedee =
    '| 14 | **Indeedee-F** | 13.25% | 49.449% | 5385-5505 | [View](https://www.pikalytics.com/pokemon/indeedee-f) | [AI](https://www.pikalytics.com/ai/pokemon/indeedee-f) |';
  assert.deepEqual(
    parsePikalyticsIndex(
      [
        indeedee,
        indeedee,
        '| 1 | **Sneasler** | 30.30% | 50.287% | 65462-64714-1 | [View](https://www.pikalytics.com/pokedex/gen9championsvgc2026regmc/Sneasler) | [AI](https://www.pikalytics.com/ai/pokedex/gen9championsvgc2026regmc/Sneasler) |',
        '| 1 | Rillaboom, Sneasler | 2627 | 26.3% |',
      ].join('\n')
    ),
    ['Indeedee-F', 'Sneasler']
  );
});

test('Pikalytics usage is overdue once it is 3 days old', () => {
  assert.equal(usageOverdue('2026-12-17', '2026-12-19'), false);
  assert.equal(usageOverdue('2026-12-17', '2026-12-20'), true);
});

test('usage rows prefer the current regulation, then the newest earlier one, a Mega reading its base species', () => {
  const row = { items: { latiosite: 0.9 }, abilities: {}, moves: {} };
  const source = (regulation) => ({ regulation, usage: { latios: row } });
  assert.deepEqual(
    usageRows('M-D', 'Latios-Mega', [
      source('M-D'),
      source('M-C'),
      undefined,
      { regulation: 'M-D' },
    ]),
    [row]
  );
  assert.deepEqual(usageRows('M-D', 'Latias', [source('M-D')]), []);
  assert.deepEqual(
    usageRows('M-D', 'Aegislash-Shield', [
      { regulation: 'M-D', usage: { aegislash: row } },
    ]),
    [row]
  );
  assert.deepEqual(usageRows('M-D', 'Latios-Mega', [source('M-C')]), [row]);
  assert.deepEqual(usageRows('M-C', 'Latios', [source('M-D')]), []);
  const older = { items: { choicescarf: 0.5 }, abilities: {}, moves: {} };
  assert.deepEqual(
    usageRows('M-D', 'Latios', [
      { regulation: 'M-B', usage: { latios: older } },
      source('M-C'),
    ]),
    [row]
  );
  assert.deepEqual(
    Object.keys(
      reduceUsage({
        Aegislash: {
          Abilities: { stancechange: 10 },
          Items: { lifeorb: 5 },
          Moves: { kingsshield: 10 },
        },
      })
    ),
    ['aegislash']
  );
});

test('ladder score averages teammate shares across form spellings', () => {
  const shares = {
    incineroar: { rillaboom: 0.5, maushold: 0.25 },
    houndoommega: { torkoal: 0.75 },
    sceptile: { torkoal: 0.25 },
  };
  assert.equal(
    ladderScore(shares, 'Rillaboom', ['Incineroar', 'Gholdengo']),
    0.25
  );
  assert.equal(ladderScore(shares, 'Maushold-Four', ['Incineroar']), 0.25);
  assert.equal(
    ladderScore(shares, 'Torkoal', ['Houndoom', 'Sceptile-Mega']),
    0.5
  );
  assert.equal(ladderScore(shares, 'Torkoal', []), 0);
  assert.equal(ladderScore(undefined, 'Torkoal', ['Houndoom']), 0);
  assert.equal(
    ladderScore({ incineroar: { rotom: 0.5 } }, 'Rotom-Wash', ['Incineroar']),
    0
  );
});

test('ladder pairings admit and rank Pokémon without a close catalog team', () => {
  const teams = [
    team('strong', [
      set('Incineroar', { item: 'Life Orb' }),
      set('Rillaboom', { item: 'Life Orb' }),
      set('Sneasler', { item: 'Life Orb' }),
      set('Garchomp', { item: 'Life Orb' }),
    ]),
    team('weak', [
      set('Gholdengo', { item: 'Life Orb' }),
      set('Gardevoir', { item: 'Life Orb' }),
    ]),
    team('far', [
      set('Torkoal', { item: 'Life Orb' }),
      set('Pelipper', { item: 'Choice Scarf' }),
    ]),
  ];
  const ladder = { incineroar: { torkoal: 0.5, gardevoir: 0.1 } };
  const rows = (options) =>
    pokemonSuggestions(
      draft.slice(0, 5),
      teams,
      'M-C',
      'Dragonite',
      '',
      options
    ).map(({ pokemon, sharedTeammates }) => [pokemon, sharedTeammates]);
  assert.deepEqual(rows({ limit: 30 }), [
    ['Garchomp', 3],
    ['Gardevoir', 1],
  ]);
  assert.deepEqual(rows({ limit: 30, ladder }), [
    ['Garchomp', 3],
    ['Torkoal', 0],
    ['Gardevoir', 1],
  ]);
});

test('swap ideas replace the member the ladder pairs least with the rest', () => {
  const teams = [team('far', [set('Torkoal', { item: 'Life Orb' })])];
  const ladder = { incineroar: { rillaboom: 0.5, torkoal: 0.5 } };
  assert.deepEqual(
    swapIdeas(draft, teams, 'M-C', 4, [], ladder).map(
      ({ pokemon, slot, sharedTeammates }) => [pokemon, slot, sharedTeammates]
    ),
    [['Torkoal', 2, 0]]
  );
  assert.deepEqual(swapIdeas(draft, teams, 'M-C'), []);
});

test('extended swap ideas keep the first rows and list each Pokémon once', () => {
  const teams = [
    team('strong', [
      set('Incineroar', { item: 'Life Orb' }),
      set('Rillaboom', { item: 'Life Orb' }),
      set('Sneasler', { item: 'Life Orb' }),
      set('Garchomp', { item: 'Life Orb' }),
      set('Tyranitar', { item: 'Focus Sash' }),
    ]),
    team('weak', [
      set('Gholdengo', { item: 'Life Orb' }),
      set('Gardevoir', { item: 'Choice Scarf' }),
    ]),
  ];
  const rows = (...rest) =>
    swapIdeas(draft, teams, 'M-C', ...rest).map(({ pokemon, slot }) => [
      pokemon,
      slot,
    ]);
  assert.deepEqual(rows(1), [['Garchomp', 3]]);
  assert.deepEqual(rows(1, [], undefined, true), [
    ['Garchomp', 3],
    ['Tyranitar', 3],
    ['Gardevoir', 0],
  ]);
});

test('ladder files reduce to the top spreads of each nature', () => {
  const spreads = {
    'Adamant:32/8/14/0/12/0': 40,
    'Adamant:31/30/5/0/0/0': 10,
    'Adamant:2/32/0/0/0/32': 0.4,
    'Adamant:252/252/0/0/0/4': 30,
    'Adamant:32/32/0/0/0/0': 30,
    'Relaxed:32/0/32/0/2/0': 0.2,
    'Relaxed:32/0/30/0/4/0': 0.1,
    'Typo:2/32/0/0/0/32': 30,
    'Sassy:32/2/0/0/32/0': 0.04,
  };
  assert.deepEqual(
    reduceSpreads({
      Aegislash: { Abilities: { 'Stance Change': 100 }, Spreads: spreads },
      Unused: { Abilities: {}, Spreads: spreads },
    }),
    {
      aegislashshield: {
        Adamant: {
          '32 HP / 8 Atk / 14 Def / 12 SpD': 0.4,
          '31 HP / 30 Atk / 5 Def': 0.1,
        },
        Relaxed: { '32 HP / 32 Def / 2 SpD': 0.002 },
      },
    }
  );
});

test('ladder spreads fall back to a base species only when its stats match', () => {
  const ladder = {
    regulation: 'M-C',
    spreads: {
      maushold: { Jolly: { '2 HP / 32 Atk / 32 Spe': 0.5 } },
      palafin: { Adamant: { '32 HP / 32 Atk / 2 Def': 0.5 } },
      swampertmega: { Adamant: { '2 HP / 32 Atk / 32 Spe': 0.4 } },
    },
  };
  assert.deepEqual(ladderSpreadShares(ladder, 'Maushold-Four', 'Jolly'), {
    '2 HP / 32 Atk / 32 Spe': 0.5,
  });
  assert.deepEqual(ladderSpreadShares(ladder, 'Swampert-Mega', 'Adamant'), {
    '2 HP / 32 Atk / 32 Spe': 0.4,
  });
  assert.deepEqual(ladderSpreadShares(ladder, 'Palafin-Hero', 'Adamant'), {});
  assert.deepEqual(ladderSpreadShares(ladder, 'Maushold-Four', 'Timid'), {});
  assert.deepEqual(ladderSpreadShares(undefined, 'Maushold', 'Jolly'), {});
});

test('data from the current or an earlier regulation may be used', () => {
  assert.equal(fallsBackTo('M-D', 'M-C'), true);
  assert.equal(fallsBackTo('M-C', 'M-D'), false);
  assert.equal(fallsBackTo('M-C', 'M-B'), true);
  assert.equal(fallsBackTo('M-D', 'M-Z'), false);
  assert.equal(fallsBackTo('M-Z', 'M-C'), true);
});

test('ladder data is overdue only after the 3rd of the month following its month', () => {
  assert.equal(previousMonth(new Date('2027-01-01T14:17:00Z')), '2026-12');
  assert.equal(
    ladderOverdue('2026-11', new Date('2027-01-03T23:59:00Z')),
    false
  );
  assert.equal(
    ladderOverdue('2026-11', new Date('2027-01-04T00:00:00Z')),
    true
  );
  assert.equal(
    ladderOverdue('2026-12', new Date('2027-01-20T00:00:00Z')),
    false
  );
});
