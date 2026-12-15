import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FETCH_ATTEMPTS, fetchWithRetry } from '../scripts/catalog-cache.mjs';
import { deduplicate, writeCatalog } from '../scripts/import-catalog.mjs';
import { parseCsv, parseSheet, sheetTabGid } from '../scripts/sheet-source.mjs';
import {
  enrich,
  enrichPastes,
  hasRepeatedItem,
  isLowDataTeam,
} from '../scripts/catalog-payloads.mjs';
import { parseCustomPaste, parsePaste } from '../src/lib/paste.ts';
import { bestEvidence, evidenceGrade } from '../src/lib/catalog.ts';
import {
  mcItems,
  mcPokemon,
  sheetCsv,
  sheetRow,
  runImport,
} from './fixtures/catalog-import.mjs';
test('bootstrap fails without sources, reuses an existing catalog, and keeps refresh explicit', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-bootstrap-'));
  const run = (...args) => runImport(directory, { REFRESH: '1' }, args);
  try {
    assert.throws(() => run('--if-missing'), /Missing cached sheet/);
    const path = join(directory, 'src/lib/data/catalog.json');
    await writeCatalog(path, {
      currentRegulation: 'M-C',
      teams: [
        {
          id: 'original',
          regulation: 'M-C',
          members: mcPokemon.map((pokemon) => ({ pokemon })),
        },
      ],
    });
    const original = await readFile(path, 'utf8');
    run('--if-missing');
    assert.equal(await readFile(path, 'utf8'), original);
    assert.throws(() => run(), /Missing cached sheet/);
    assert.equal(await readFile(path, 'utf8'), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('sheetTabGid finds the exact tab name and rejects unknown pages', () => {
  const tab = (name, gid) =>
    `items.push({name: "${name}", pageUrl: "https:\\/\\/docs.google.com\\/x?gid=${gid}", gid: "${gid}"`;
  const html = [
    tab('Champions M-C', '2001945654'),
    tab('Champions M-D', '111'),
    tab('Champions M-D Featured Teams', '222'),
  ].join('\n');
  assert.equal(sheetTabGid(html, 'M-D'), '111');
  assert.equal(sheetTabGid(html, 'M-E'), null);
  assert.throws(() => sheetTabGid('<html></html>', 'M-D'), /not recognised/);
});

test('fetchWithRetry retries transient failures only and gives up eventually', async () => {
  const original = globalThis.fetch;
  const attempts = [];
  const deny = (status) => {
    attempts.push(status);
    return new Response('', { status });
  };
  try {
    globalThis.fetch = () => (attempts.length < 2 ? deny(503) : deny(200));
    assert.equal((await fetchWithRetry('https://example.test/x')).status, 200);
    assert.equal(attempts.length, 3);

    attempts.length = 0;
    globalThis.fetch = () => deny(404);
    assert.equal((await fetchWithRetry('https://example.test/x')).status, 404);
    assert.equal(attempts.length, 1);

    attempts.length = 0;
    globalThis.fetch = () => deny(500);
    assert.equal((await fetchWithRetry('https://example.test/x')).status, 500);
    assert.equal(attempts.length, FETCH_ATTEMPTS);

    attempts.length = 0;
    globalThis.fetch = () => {
      attempts.push('rejected');
      throw new TypeError('fetch failed');
    };
    await assert.rejects(
      fetchWithRetry('https://example.test/x'),
      /fetch failed/
    );
    assert.equal(attempts.length, FETCH_ATTEMPTS);
  } finally {
    globalThis.fetch = original;
  }
});

test('a team is low data unless every member has an item, ability, and four moves', () => {
  const team = (change = {}) => ({
    members: mcPokemon.map((pokemon, index) => ({
      pokemon,
      item: 'Item',
      ability: 'Ability',
      moves: ['A', 'B', 'C', 'D'],
      nature: null,
      spread: null,
      ...(index === 2 ? change : {}),
    })),
  });
  assert.equal(isLowDataTeam(team()), false);
  assert.equal(isLowDataTeam(team({ item: null })), true);
  assert.equal(isLowDataTeam(team({ ability: '' })), true);
  assert.equal(isLowDataTeam(team({ moves: ['A', 'B', 'C'] })), true);
  assert.equal(isLowDataTeam(team({ moves: [] })), true);
});

test('a team repeats an item when two members hold the same one, ignoring case', () => {
  const team = (items) => ({
    members: mcPokemon.map((pokemon, index) => ({
      pokemon,
      item: items[index],
    })),
  });
  assert.equal(hasRepeatedItem(team(mcItems)), false);
  assert.equal(hasRepeatedItem(team(mcItems.with(4, mcItems[0]))), true);
  assert.equal(
    hasRepeatedItem(team(mcItems.with(4, mcItems[0].toLowerCase()))),
    true
  );
  assert.equal(
    hasRepeatedItem(team(mcItems.with(4, null).with(5, null))),
    false
  );
});

test('CSV handles quoted commas/newlines/escaped quotes and rejects truncation', () => {
  assert.deepEqual(parseCsv('a,"b,b","c""d"\r\n1,"two\nlines",3'), [
    ['a', 'b,b', 'c"d'],
    ['1', 'two\nlines', '3'],
  ]);
  assert.throws(() => parseCsv('a,"unfinished'));
  assert.throws(() => parseCsv('a,"done"junk'));
  assert.throws(() => parseSheet('broken,csv', 'M-C'));
});

test('CSV accepts uneven row widths and mixed newline forms', () => {
  assert.deepEqual(parseCsv('a,b\r\nc\nd,e,f\r,,'), [
    ['a', 'b'],
    ['c'],
    ['d', 'e', 'f'],
    ['', '', ''],
  ]);
});

test('deduplication keeps independent evidence and repeat imports stable', () => {
  const first = {
    id: 'one',
    sheetIds: ['MC1'],
    reports: [
      {
        event: 'Worlds',
        rank: 'Champion',
        sourceUrl: 'https://example.com/one',
      },
    ],
  };
  const second = {
    id: 'one',
    sheetIds: ['MC2'],
    reports: [
      {
        event: 'Ladder',
        rank: 'Peak 3rd',
        sourceUrl: 'https://example.com/two',
      },
    ],
  };
  const output = deduplicate(structuredClone([first, second, first]));
  assert.equal(output.length, 1);
  assert.equal(output[0].reports.length, 2);
  assert.deepEqual(output[0].sheetIds, ['MC1', 'MC2']);
  assert.deepEqual(deduplicate(structuredClone(output)), output);
});
test('parseSheet extracts Report / Video and Other Links URLs and ignores non-URL notes', () => {
  const row = (id, paste, event, rank, source, reportVideo, otherLinks) =>
    sheetRow(id, {
      pokemon: mcPokemon,
      items: mcItems,
      paste: `https://pokepast.es/${paste}`,
      event,
      rank,
      source,
      reportVideo,
      otherLinks,
    });
  const parsed = parseSheet(
    sheetCsv([
      row(
        'MC1',
        '0123456789abcdef',
        'Regional',
        'Top 8',
        'https://x.com/p/status/1',
        'youtube.com/watch?v=aaaaaaaaaaa&si=share',
        'https://play.limitlesstcg.com/t/1'
      ),
      row(
        'MC2',
        'fedcba9876543210',
        'Video',
        '',
        'No Tweet',
        'https://youtu.be/bbbbbbbbbbb?si=abc',
        'Tera Square Offline Meetup #2 Team'
      ),
      row(
        'MC3',
        '1111222233334444',
        'Meetup',
        '1st',
        'https://x.com/p/status/3',
        'Tera Square Offline Meetup #2 Team',
        'https://youtu.be/ccccccccccc?t=67'
      ),
    ]),
    'M-C'
  );
  assert.deepEqual(
    parsed.map(({ reports }) =>
      reports.map(({ event, rank, sourceUrl }) => [event, rank, sourceUrl])
    ),
    [
      [
        ['Regional', 'Top 8', 'https://x.com/p/status/1'],
        ['YouTube video', '', 'https://www.youtube.com/watch?v=aaaaaaaaaaa'],
        ['Regional', '', 'https://play.limitlesstcg.com/t/1'],
      ],
      [['Video', '', 'https://www.youtube.com/watch?v=bbbbbbbbbbb']],
      [
        ['Meetup', '1st', 'https://x.com/p/status/3'],
        ['Meetup', '', 'https://youtu.be/ccccccccccc?t=67'],
      ],
    ]
  );
});

test('paste enrichment matches species and item, never array position', () => {
  const members = Array.from({ length: 6 }, (_, i) => ({
    pokemon: `Pokemon${i}`,
    item: `Item${i}`,
  }));
  const paste = [...members]
    .reverse()
    .map(
      (m) =>
        `${m.pokemon} @ ${m.item}\nAbility: Ability\nLevel: 50\nEVs: 32 HP\nAdamant Nature\n- Protect`
    )
    .join('\n\n');
  const enriched = enrich(
    { members, pasteUrl: 'https://pokepast.es/example' },
    { paste }
  );
  assert.equal(enriched.members[0].pokemon, 'Pokemon0');
  assert.equal(enriched.members[0].spread, '32 HP');
  assert.deepEqual(enriched.members[0].moves, ['Protect']);
  assert.match(enriched.members[0].set, /^Pokemon0 @ Item0/);
  assert.doesNotMatch(enriched.members[0].set, /Level:/);
  assert.equal(enriched.paste, paste);
  assert.match(enriched.paste, /Level: 50/);
  assert.throws(() =>
    enrich(
      { members, pasteUrl: '' },
      { paste: paste.replace('Item0', 'Different item') }
    )
  );
  const cosmetic = enrich(
    {
      members: [
        { pokemon: 'Sinistcha-Masterpiece', item: 'Colbur Berry' },
        ...members.slice(1),
      ],
      pasteUrl: '',
    },
    {
      paste: [
        'Sinistcha @ Colbur Berry',
        ...members.slice(1).map((m) => `${m.pokemon} @ ${m.item}`),
      ]
        .map((set) => `${set}\nAbility: Ability\n- Protect`)
        .join('\n\n'),
    }
  );
  assert.equal(cosmetic.members[0].pokemon, 'Sinistcha-Masterpiece');
  assert.deepEqual(cosmetic.members[0].moves, ['Protect']);
  const curly = enrich(
    {
      members: [
        { pokemon: 'Tatsugiri-Curly-Mega', item: 'Tatsugirinite' },
        ...members.slice(1),
      ],
      pasteUrl: '',
    },
    {
      paste: [
        'Tatsugiri @ Tatsugirinite',
        ...members.slice(1).map((m) => `${m.pokemon} @ ${m.item}`),
      ]
        .map((set) => `${set}\nAbility: Ability\n- Protect`)
        .join('\n\n'),
    }
  );
  assert.equal(curly.members[0].pokemon, 'Tatsugiri-Curly-Mega');
  for (const [sheet, pasted] of [
    ['Aegislash', 'Aegislash-Shield'],
    ['Floette-Mega', 'Floette-Eternal'],
  ]) {
    const alias = enrich(
      {
        members: [{ pokemon: sheet, item: 'Life Orb' }, ...members.slice(1)],
        pasteUrl: '',
      },
      {
        paste: [
          `${pasted} @ Life Orb`,
          ...members.slice(1).map((m) => `${m.pokemon} @ ${m.item}`),
        ]
          .map((set) => `${set}\nAbility: Ability\n- Protect`)
          .join('\n\n'),
      }
    );
    assert.equal(alias.members[0].pokemon, sheet);
    assert.deepEqual(alias.members[0].moves, ['Protect']);
  }
});

test('paste notes recover only explicit ladder results without duplicating claims', () => {
  const members = Array.from({ length: 6 }, (_, i) => ({
    pokemon: 'Pokemon' + i,
    item: 'Item' + i,
  }));
  const paste = members
    .map(
      (m) =>
        `${m.pokemon} @ ${m.item}\nAbility: Ability\nAdamant Nature\n- Protect`
    )
    .join('\n\n');
  const team = {
    pasteUrl: 'https://pokepast.es/6fd031d71fe87a17',
    regulation: 'M-B',
    members,
    reports: [
      {
        event: 'Averagewoopfan X post',
        rank: '',
        sourceUrl: 'https://x.com/averagewoopfan/status/2094857849721807173',
      },
    ],
  };
  const notes = [
    'Notable Achievements: ',
    '71st/4254 Grand Champions Festival Encore,',
    '1st/22 Hatterene Series Summer Showdown,',
    '1st/46 Poképal Smackdown #156, ',
    'Achieved Champion Tier',
  ].join('\r\n');
  const enriched = enrich(team, { paste, notes });
  assert.equal(enriched.pasteNotes, notes);
  assert.deepEqual(enriched.reports, [
    ...team.reports,
    {
      event: 'Champions ranked battles',
      rank: 'Champion Tier',
      sourceUrl: team.pasteUrl,
    },
  ]);
  assert.deepEqual(team.reports, [
    {
      event: 'Averagewoopfan X post',
      rank: '',
      sourceUrl: 'https://x.com/averagewoopfan/status/2094857849721807173',
    },
  ]);
  const credential = bestEvidence(enriched, 'M-C');
  assert.equal(credential.label, 'Champion Tier');
  assert.equal(credential.platform, 'Champions ladder');
  assert.equal(evidenceGrade(credential.level), 'strong');
  assert.deepEqual(
    enrich(enriched, { paste, notes }).reports,
    enriched.reports
  );

  const unrecognized = enrich(
    { ...team, reports: [] },
    {
      paste,
      notes: [
        'Champion',
        '71st/4254 Grand Champions Festival Encore,',
        '1st/22 Hatterene Series Summer Showdown,',
        'Format: gen9championsvgc2026regmb',
        'Reached Rank 3',
        'Achieved Rank 3',
        'Achieved Rank 0',
        'Global rank: 0',
        'Peak rank: 9007199254740992',
        'Season finish: 1.5',
        'Showdown peak: -4',
      ].join('\n'),
    }
  );
  assert.deepEqual(unrecognized.reports, []);
  assert.throws(
    () => enrich(team, { paste, notes: 42 }),
    /Paste notes must be a string/
  );
});

test('paste notes recognize only the documented ladder annotation forms', () => {
  const members = Array.from({ length: 6 }, (_, i) => ({
    pokemon: 'Pokemon' + i,
    item: 'Item' + i,
  }));
  const paste = members
    .map((member) => member.pokemon + ' @ ' + member.item + '\n- Protect')
    .join('\n\n');
  const notes = [
    ' achieved champions tier! ',
    'Reached Champion Tier.',
    'Reached Champions Tier',
    'Achieved Rank 1',
    'Reached Rank 1',
    'Reached Rank 2!',
    'Reached Master Ball',
    'Achieved Master Ball.',
    'Global rank: 4th',
    'Champions global rank: #5',
    'Champions rank: #6th',
    'Peak rank: #7',
    'Season finish #8',
    'Showdown peak: #9th',
  ].join('\n');
  const reports = enrich(
    {
      pasteUrl: 'https://pokepast.es/0123456789abcdef',
      members,
      reports: [],
    },
    { paste, notes }
  ).reports;
  const expected = [
    'Champions ranked battles|Champions Tier',
    'Champions ranked battles|Champion Tier',
    'Champions ranked battles|Rank 1',
    'Champions ranked battles|Rank 2',
    'Champions ranked battles|Master Ball',
    'Champions ranked battles|Reported #4',
    'Champions ranked battles|Reported #5',
    'Champions ranked battles|Reported #6',
    'Champions ranked battles|Peak #7',
    'Champions ranked battles|Season finish #8',
    'Showdown ladder|Peak #9',
  ];
  assert.deepEqual(
    reports.map(({ event, rank }) => event + '|' + rank),
    expected
  );
  assert.deepEqual(
    enrich(
      {
        pasteUrl: 'https://pokepast.es/0123456789abcdef',
        members,
        reports: [],
      },
      { paste, notes: 'Achieved Rank 2' }
    ).reports.map(({ rank }) => rank),
    ['Rank 2']
  );
});

test('paste parser preserves complete sets and rejects unsafe input', () => {
  const blocks = Array.from(
    { length: 6 },
    (_, i) =>
      `Nickname${i} (Pokemon-${i}) @ Item ${i}\r\nAbility: Ability ${i}\r\nIVs: 0 Atk\r\nEVs: ${i + 1} HP\r\nJolly Nature\r\n- Move ${i}`
  );
  const members = parsePaste(blocks.join('\r\n\r\n'));
  assert.equal(members[0].pokemon, 'Pokemon-0');
  assert.doesNotMatch(members[0].set, /IVs:/);
  assert.throws(() => parsePaste(blocks.slice(0, 5).join('\n\n')), /six/);
  assert.throws(
    () => parsePaste([...blocks.slice(0, 5), blocks[0]].join('\n\n')),
    /duplicate/
  );
  assert.throws(() => parsePaste('x'.repeat(50001)), /Invalid/);
  assert.throws(
    () =>
      parsePaste(blocks.join('\n\n').replace('- Move 0', '- Move 0\n- move-0')),
    /Pokemon-0 has duplicate moves/
  );
  assert.throws(
    () =>
      parsePaste(
        blocks
          .join('\n\n')
          .replace('- Move 0', '- One\n- Two\n- Three\n- Four\n- Five')
      ),
    /Pokemon-0 has more than four moves/
  );
});

test('normalizes team sheets to champions formatting', () => {
  const paste = [
    'Dragonite (M) @ Dragoninite\nAbility: Inner Focus\nLevel: 50\nEVs: 12 HP / 252 SpA / 252 Spe\nTimid Nature\n- Dragon Pulse\n- Tailwind\n- Flamethrower\n- Protect',
    'Rillaboom (M) @ Miracle Seed\nAbility: Grassy Surge\nLevel: 50\nEVs: 252 HP / 84 Atk / 4 Def / 108 SpD / 60 Spe\nAdamant Nature\n- Grassy Glide\n- Wood Hammer\n- Fake Out\n- High Horsepower',
    'Weavile (F) @ Focus Sash\nAbility: Pickpocket\nLevel: 50\nTera Type: Dark\nEVs: 44 HP / 252 Atk / 220 Spe\nJolly Nature\n- Icicle Crash\n- Fake Out\n- Protect\n- Knock Off',
    'Gholdengo @ Grassy Seed\nAbility: Good as Gold\nLevel: 50\nTera Type: Water\nEVs: 236 HP / 124 Def / 92 SpA / 28 SpD / 28 Spe\nBold Nature\nIVs: 31 Atk\n- Protect\n- Nasty Plot\n- Shadow Ball\n- Make It Rain',
    'Golisopod (F) @ Golisopite\nAbility: Emergency Exit\nLevel: 50\nTera Type: Water\nEVs: 236 HP / 252 Atk / 12 Def / 12 SpD\nBrave Nature\n- Iron Head\n- Leech Life\n- First Impression\n- Wide Guard',
    'Milotic (F) @ Leftovers\nAbility: Competitive\nLevel: 50\nEVs: 252 HP / 212 Def / 36 SpA / 12 SpD\nCalm Nature\nIVs: 31 Atk\n- Muddy Water\n- Hypnosis\n- Coil\n- Protect',
  ].join('\n\n');

  const members = parsePaste(paste);
  assert.equal(members.length, 6);
  assert.equal(members[0].spread, '2 HP / 32 SpA / 32 Spe');
  assert.equal(members[1].spread, '32 HP / 11 Atk / 1 Def / 14 SpD / 8 Spe');
  assert.equal(members[2].spread, '6 HP / 32 Atk / 28 Spe');
  assert.equal(members[3].spread, '30 HP / 16 Def / 12 SpA / 4 SpD / 4 Spe');
  assert.equal(members[4].spread, '30 HP / 32 Atk / 2 Def / 2 SpD');
  assert.equal(members[5].spread, '32 HP / 27 Def / 5 SpA / 2 SpD');

  for (const member of members) {
    assert.doesNotMatch(member.set, /IVs:/);
    assert.doesNotMatch(member.set, /Level:/);
    assert.doesNotMatch(member.set, /Tera Type:/);
    assert.doesNotMatch(member.set, /252/);
    assert.match(member.set, /Ability:/);
    assert.match(member.set, /Nature/);
    assert.match(member.set, /- /);
  }
});

test('custom paste requires every editable field without tightening catalog parsing', () => {
  const blocks = Array.from(
    { length: 6 },
    (_, i) =>
      `Pokemon${i} @ Item${i}\nAbility: Ability${i}\nEVs: 4 HP / 252 Atk / 252 Spe\nJolly Nature\n- Move ${i}A\n- Move ${i}B\n- Move ${i}C\n- Move ${i}D`
  );
  const paste = blocks.join('\n\n');
  assert.equal(parseCustomPaste(paste).length, 6);
  assert.equal(parsePaste(paste.replace('Ability: Ability0\n', '')).length, 6);
  assert.equal(
    parseCustomPaste(
      paste
        .replace('Pokemon0 @ Item0', 'Gengar @ Gengarite')
        .replace('Ability: Ability0\n', '')
    ).length,
    6
  );
  for (const [removed, error] of [
    [' @ Item0', /missing an item/],
    ['Ability: Ability0\n', /missing an ability/],
    ['EVs: 4 HP / 252 Atk / 252 Spe\n', /missing EVs/],
    ['Jolly Nature\n', /missing a nature/],
    ['- Move 0D', /exactly four moves/],
  ])
    assert.throws(() => parseCustomPaste(paste.replace(removed, '')), error);
  assert.throws(
    () => parseCustomPaste(paste.replace('- Move 0D', '- Move 0A')),
    /duplicate moves/
  );
  assert.throws(
    () => parseCustomPaste(paste.replace('Pokemon1 @', 'Pokemon0 @')),
    /duplicate Pokémon/
  );
});

test('paste failures stay isolated and retain previous enrichment', async () => {
  const stubs = (id) => ({
    id,
    pasteUrl: `https://pokepast.es/${id}`,
    members: Array.from({ length: 6 }, (_, i) => ({
      pokemon: `Pokemon${i}`,
      item: `Item${i}`,
      ability: null,
      moves: [],
      nature: null,
      spread: null,
    })),
    paste: null,
    pasteNotes: null,
  });
  const paste = Array.from(
    { length: 6 },
    (_, i) =>
      `Pokemon${i} @ Item${i}\nAbility: Ability\nEVs: 32 HP\nAdamant Nature\n- Protect`
  ).join('\n\n');
  const previous = enrich(stubs('old'), { paste, notes: 'published' });
  const teams = [stubs('old'), stubs('new'), stubs('good')];
  const stats = await enrichPastes(teams, {
    previousTeams: [previous],
    concurrency: 2,
    loadPaste: async ({ id }) => {
      if (id === 'good') return { paste };
      throw new Error('temporary outage');
    },
  });
  assert.deepEqual(stats, { attempted: 3, enriched: 1, failed: 2 });
  assert.equal(teams[0].paste, paste);
  assert.equal(teams[0].members[0].ability, 'Ability');
  assert.equal(teams[0].pasteError, 'temporary outage');
  assert.equal(teams[1].paste, null);
  assert.equal(teams[1].pasteError, 'temporary outage');
  assert.equal(teams[2].pasteError, undefined);
});

test('partial imports retain compatible prior sets without masking sheet changes', async () => {
  const team = (item = 'Item0') => ({
    id: 'team',
    pasteUrl: 'https://pokepast.es/team',
    members: Array.from({ length: 6 }, (_, i) => ({
      pokemon: `Pokemon${i}`,
      item: i ? `Item${i}` : item,
      ability: null,
      moves: [],
      nature: null,
      spread: null,
    })),
    paste: null,
    pasteNotes: null,
  });
  const paste = Array.from(
    { length: 6 },
    (_, i) =>
      `Pokemon${i} @ Item${i}\nAbility: Ability\nAdamant Nature\n- Protect`
  ).join('\n\n');
  const previous = enrich(team(), { paste });

  const compatible = team();
  const retained = await enrichPastes([compatible], {
    previousTeams: [previous],
    limit: 0,
    loadPaste: () => assert.fail('limit zero must not fetch'),
  });
  assert.deepEqual(retained, { attempted: 0, enriched: 0, failed: 0 });
  assert.equal(compatible.paste, paste);
  assert.equal(compatible.members[0].ability, 'Ability');

  const changed = team('New Item');
  await enrichPastes([changed], {
    previousTeams: [previous],
    limit: 0,
    loadPaste: () => assert.fail('limit zero must not fetch'),
  });
  assert.equal(changed.paste, null);
  assert.equal(changed.members[0].item, 'New Item');
  assert.equal(changed.members[0].ability, null);
});

test('successful refresh removes stale note results and failed refresh retains prior evidence', async () => {
  const sourceReports = [
    {
      event: 'Source post',
      rank: '',
      sourceUrl: 'https://x.com/player/status/1',
    },
  ];
  const makeTeam = () => ({
    id: 'team',
    pasteUrl: 'https://pokepast.es/team',
    regulation: 'M-B',
    reports: structuredClone(sourceReports),
    members: Array.from({ length: 6 }, (_, i) => ({
      pokemon: 'Pokemon' + i,
      item: 'Item' + i,
      ability: null,
      moves: [],
      nature: null,
      spread: null,
    })),
    paste: null,
    pasteNotes: null,
  });
  const paste = Array.from(
    { length: 6 },
    (_, i) =>
      'Pokemon' +
      i +
      ' @ Item' +
      i +
      '\nAbility: Ability\nEVs: 32 HP\nAdamant Nature\n- Protect'
  ).join('\n\n');
  const priorNotes = [
    'Notable Achievements:',
    '71st/4254 Grand Champions Festival Encore,',
    '1st/22 Hatterene Series Summer Showdown,',
    '1st/46 Poképal Smackdown #156,',
    'Achieved Champion Tier',
  ].join('\n');
  const previous = enrich(makeTeam(), { paste, notes: priorNotes });
  const updated = makeTeam();
  const currentNotes =
    'Notable Achievements:\n1st/22 Hatterene Series Summer Showdown,';
  await enrichPastes([updated], {
    previousTeams: [previous],
    loadPaste: async () => ({ paste, notes: currentNotes }),
  });
  assert.deepEqual(updated.reports, sourceReports);
  assert.equal(updated.pasteNotes, currentNotes);

  const failed = makeTeam();
  await enrichPastes([failed], {
    previousTeams: [previous],
    loadPaste: async () => {
      throw new Error('temporary outage');
    },
  });
  assert.equal(failed.paste, paste);
  assert.equal(failed.members[0].ability, 'Ability');
  assert.equal(failed.pasteError, 'temporary outage');
  assert.deepEqual(failed.reports, [
    ...sourceReports,
    {
      event: 'Champions ranked battles',
      rank: 'Champion Tier',
      sourceUrl: failed.pasteUrl,
    },
  ]);
});

test('invalid refresh preserves existing catalog', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-import-'));
  try {
    const path = join(directory, 'catalog.json');
    await writeCatalog(path, { teams: [{ id: 'original' }] });
    await assert.rejects(writeCatalog(path, { teams: [] }));
    assert.equal(
      JSON.parse(await readFile(path, 'utf8')).teams[0].id,
      'original'
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
