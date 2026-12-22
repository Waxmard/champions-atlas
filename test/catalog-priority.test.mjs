import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePoch } from '../scripts/poch-source.mjs';
import { pochUrl, reportTitle } from '../src/lib/source-labels.ts';
import {
  admittedTeams,
  bestEvidence,
  compareTeams,
  evidence,
  evidenceGrade,
  isExcludedCatalogEvent,
  listingReason,
  reportUrl,
  sourceName,
  sourceRows,
  youtubeChannelNames,
} from '../src/lib/catalog.ts';
import {
  catalogSuggestions,
  parseSavedTeams,
  saveTeam,
} from '../src/lib/workbench.ts';
import { catalogSpreadSuggestions } from '../src/lib/spread-suggestions.ts';
import { createTeamStore } from '../src/lib/team-store.ts';
import { standingsTournamentId } from '../src/lib/custom-rules.ts';
import { memoryBackend } from './fixtures/memory-backend.mjs';

const roster = [
  'Raichu',
  'Espathra',
  'Archaludon',
  'Politoed',
  'Charizard',
  'Venusaur',
];
const member = (pokemon) => ({
  pokemon,
  item: null,
  ability: null,
  moves: [],
  nature: null,
  spread: null,
});
const report = (event, rank, entrants) => ({
  event,
  rank,
  sourceUrl: '',
  ...(entrants === undefined ? {} : { entrants }),
});
const ladderTeam = (
  id,
  rank,
  regulation = 'M-C',
  publishedAt = '2026-01-01'
) => ({
  id,
  regulation,
  publishedAt,
  reports: [{ event: 'Champions ranked battles', rank, sourceUrl: '' }],
});
const tournamentTeam = (
  id,
  report_,
  regulation = 'M-C',
  publishedAt = '2026-01-01'
) => ({ id, regulation, publishedAt, reports: [report_] });
const tournament = {
  id: '6ab431f2e905c1db68748c9c-1',
  player: 'player',
  event: 'Mudkip’s Marsh Pit #6',
  date: '2026-10-05T00:00:00.000Z',
  format: 'M-C',
  rule: 'double',
  players: 40,
  placement: 1,
  country: 'US',
  team: roster.map((name) => ({ en: name, name })),
};
const social = {
  id: '2106083996589555887',
  handle: 'player',
  displayName: 'Player',
  date: '2026-10-05T00:00:00.000Z',
  postUrl: 'https://x.com/player/status/2106083996589555887',
  rule: 'double',
  rank: 4,
  tier: null,
  tierRank: null,
  rating: null,
  event: null,
  place: 0,
  wins: 0,
  losses: 0,
  teamName: null,
  code: null,
  mons: roster.map((name) => ({ name })),
};
const flightPage = (entries) => {
  const body = JSON.stringify([
    '$',
    'section',
    null,
    {
      children: {
        props: {
          entries,
          x: [social],
          ladderSeasons: [{ season: 3, teams: [social] }],
        },
      },
    },
  ]);
  const chunk =
    ':HL["ignored.css","style"]\n0:I["ignored-module"]\nfa3:' + body + '\n';
  return (
    '<html><body><script>self.__next_f.push([0,null])</script><script>self.__next_f.push([1,' +
    JSON.stringify(chunk) +
    '])</script></body></html>'
  );
};
const tournamentResult = (row) => parsePoch(flightPage([row]));
const saved = (report_) => ({
  id: 'saved',
  name: 'Saved',
  origin: 'catalog',
  changeSlot: null,
  sources: [],
  original: {
    id: 'catalog',
    name: 'Published',
    regulation: 'M-C',
    pasteUrl: '',
    members: roster.map(member),
    paste: null,
    reports: report_ ? [report_] : [],
    sheetIds: [],
    creator: '',
    publishedAt: '',
    replicaCode: null,
    replicaStatus: '',
    pasteNotes: null,
  },
  members: roster.map(member),
});

test('Poch tournament entrants are validated', () => {
  const valid = tournamentResult(tournament);
  const team = valid.teams.find(
    (candidate) => candidate.id === 'poch-tournament-' + tournament.id
  );
  assert.equal(team.reports[0].entrants, 40);

  for (const players of [undefined, null, 0]) {
    const row = { ...tournament, players };
    if (players === undefined) delete row.players;
    const parsed = tournamentResult(row);
    const published = parsed.teams.find(
      (candidate) => candidate.id === 'poch-tournament-' + row.id
    );
    assert.ok(published);
    assert.equal(Object.hasOwn(published.reports[0], 'entrants'), false);
  }
  for (const players of ['0', -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '40']) {
    const result = tournamentResult({ ...tournament, players });
    assert.equal(
      result.skipped.find((row) => row.source === 'entries').reason,
      'invalid_position'
    );
  }
  const tooManyPlaced = tournamentResult({ ...tournament, placement: 41 });
  assert.equal(
    tooManyPlaced.skipped.find((row) => row.source === 'entries').reason,
    'invalid_position'
  );
  assert.equal(
    team.reports[0].sourceUrl,
    'https://play.limitlesstcg.com/tournament/6ab431f2e905c1db68748c9c/standings'
  );
});

test('excluded event classification matches only its event and tournament IDs', () => {
  const prefix = 'poch-tournament-6ab431f2e905c1db68748c9c-';
  for (const suffix of ['1', '60'])
    assert.equal(isExcludedCatalogEvent({ id: prefix + suffix }), true, suffix);
  for (const suffix of ['', '0', '01', '-1', '1-extra'])
    assert.equal(
      isExcludedCatalogEvent({ id: prefix + suffix }),
      false,
      suffix
    );
  assert.equal(
    isExcludedCatalogEvent({ id: 'poch-tournament-other-1' }),
    false
  );
  assert.equal(isExcludedCatalogEvent({}), false);
  assert.equal(
    isExcludedCatalogEvent({
      id: 'poch-tournament-6b0a4d9ae0b5cca158bbf4aa-3',
    }),
    true
  );

  for (const event of ["Mudkip's Marsh Pit #6", 'Mudkip’s Marsh Pit #6'])
    assert.equal(
      isExcludedCatalogEvent({ reports: [report(event, '')] }),
      true,
      event
    );
  for (const event of [
    'Mudkip’s Marsh Pit #5',
    'Mudkip’s Marsh Pit #60',
    'Marsh Pit #6 Open',
  ])
    assert.equal(
      isExcludedCatalogEvent({ reports: [report(event, '')] }),
      false,
      event
    );
  for (const event of [
    'Off Meta Fight Club #15 (NEW RULES!)',
    "Veteran's Cup - S1",
    '⛩️Chadweezy95 VGC|Battle of Regidrago! TM Ep44!⛩️',
  ])
    assert.equal(
      isExcludedCatalogEvent({ reports: [report(event, '')] }),
      true,
      event
    );
  for (const event of [
    "Talon's Fight Club #102",
    'Circuito VGC #10 REG MD | Z2 Gaming',
    '⛩️Chadweezy95 VGC Champions Tournament Ep 41!⛩️',
  ])
    assert.equal(
      isExcludedCatalogEvent({ reports: [report(event, '')] }),
      false,
      event
    );
});

test('admitted teams drop excluded events and Master Ball ranks', () => {
  const kept = { id: 'kept-team', regulation: 'M-C', reports: [] };
  const excludedEvent = {
    id: 'poch-tournament-6ab431f2e905c1db68748c9c-1',
    regulation: 'M-A',
    reports: [],
  };
  const masterBall = {
    id: 'master-ball-team',
    regulation: 'M-C',
    reports: [report('Champions ranked battles', 'Master Ball 4')],
  };
  assert.deepEqual(admittedTeams([kept, excludedEvent, masterBall], 'M-C'), [
    kept,
  ]);
});

test('saved report entrant metadata remains optional, retained, and protected from corruption', async () => {
  const backend = memoryBackend();
  const store = createTeamStore(backend);
  await store.load();
  const withEntrants = saved({
    event: 'Mudkip’s Marsh Pit #6',
    rank: '1st',
    sourceUrl: pochUrl,
    entrants: 40,
  });
  withEntrants.original.id = 'poch-tournament-6ab431f2e905c1db68748c9c-1';
  await saveTeam(store, withEntrants);
  const restored = store.teams()[0];
  assert.equal(restored.original.id, withEntrants.original.id);
  assert.equal(restored.original.reports[0].event, 'Mudkip’s Marsh Pit #6');
  assert.equal(restored.original.reports[0].entrants, 40);
  const edited = structuredClone(withEntrants);
  edited.name = 'Edited';
  edited.original.reports = [
    { event: 'Changed', rank: '2nd', sourceUrl: pochUrl },
  ];
  await saveTeam(store, edited);
  assert.equal(store.teams()[0].original.reports[0].entrants, 40);
  assert.equal(
    store.teams()[0].original.reports[0].event,
    'Mudkip’s Marsh Pit #6'
  );

  const legacy = saved({ event: 'Legacy', rank: '1st', sourceUrl: pochUrl });
  assert.equal(
    Object.hasOwn(parseSavedTeams([legacy])[0].original.reports[0], 'entrants'),
    false
  );
  for (const entrants of [0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const corrupt = structuredClone(legacy);
    corrupt.original.reports[0].entrants = entrants;
    assert.throws(
      () => parseSavedTeams([corrupt]),
      /Existing data has been left untouched/
    );
    const before = store.teams();
    const writes = backend.writes;
    await assert.rejects(
      saveTeam(
        store,
        saved({ event: 'Bad', rank: '1st', sourceUrl: pochUrl, entrants })
      ),
      /Existing data has been left untouched/
    );
    assert.equal(store.teams(), before);
    assert.equal(backend.writes, writes);
  }
});

test('achievement bands are observable through grades and platform', () => {
  const grade = (event, rank, entrants, regulation = 'M-C', current = 'M-C') =>
    evidenceGrade(
      evidence(report(event, rank, entrants), regulation, current).level
    );
  assert.equal(grade('Worlds 2026', '9th'), 'strong');
  assert.equal(grade('Worlds 2026', 'Top cut'), 'strong');
  assert.equal(grade('Worlds 2026', '33rd'), 'reported');
  assert.equal(grade('Baltimore Regional 2027', '8th'), 'strong');
  assert.equal(grade('Baltimore Regional 2027', '9th'), 'reported');
  assert.equal(grade('Baltimore Regional Challenge', 'Champion'), 'reported');
  assert.equal(grade('Frankfurt Regional Championships', 'Top cut'), 'strong');
  assert.equal(grade('Louisville Regional 2027', 'Champion'), 'strong');
  assert.equal(grade('Frankfurt Regional 2027', '8th'), 'strong');
  assert.equal(grade('Gdańsk Regional 2027', '9th'), 'reported');
  assert.equal(grade('Event', '8th', 32), 'strong');
  assert.equal(grade('Event', '9th', 32), 'reported');
  assert.equal(grade('Event', '8th', 8), 'reported');
  assert.equal(grade('Event', 'Champion'), 'reported');
  assert.equal(grade('Champions ranked battles', 'Master Ball 1'), 'strong');
  assert.equal(
    grade('Champions ranked battles', 'Masterball Rank 1'),
    'strong'
  );
  assert.equal(grade('Champions ranked battles', 'Master Ball 2'), 'strong');
  assert.equal(
    grade('Champions ranked battles', 'Master Ball Rank 3'),
    'qualified'
  );
  assert.equal(grade('Champions ranked battles', 'Master Ball 4'), 'qualified');
  assert.equal(grade('Champions ranked battles', 'Master Ball'), 'qualified');
  assert.equal(
    grade('Champions ranked battles', 'Master Ball', undefined, 'M-B'),
    'reported'
  );
  assert.equal(grade('Champions ranked battles', 'Rank 3'), 'reported');
  assert.equal(grade('Champions ranked battles', 'Rank1'), 'reported');
  assert.equal(
    grade('Champions ranked battles', 'Master Ball Rank1'),
    'reported'
  );
  assert.equal(grade('Ladder', 'Champion Tier'), 'strong');
  assert.equal(grade('Ladder', 'Champion'), 'strong');
  assert.equal(grade('Showdown Ladder', 'Reported #1'), 'strong');
  assert.equal(grade('Showdown Ladder (Bo3)', 'Peak #1'), 'strong');
  assert.equal(grade('Champions ranked battles', 'Reported #0'), 'reported');
  assert.equal(
    grade('Champions ranked battles', 'Reported #9007199254740993'),
    'reported'
  );
  assert.equal(grade('', '1st'), 'none');
  assert.equal(grade('Event', ''), 'none');

  assert.equal(
    evidence(report('Champions ranked battles', 'Master Ball 1'), 'M-C', 'M-C')
      .platform,
    'Champions ladder'
  );
  assert.equal(
    evidence(report('Showdown Ladder', 'Reported #1'), 'M-C', 'M-C').platform,
    'Showdown'
  );
  const top = evidence(report('Worlds 2026', 'Top 16'), 'M-C', 'M-C');
  assert.equal(top.platform, 'Tournament');
  assert.equal(top.label, 'Top 16');
  assert.equal(evidence(report(), 'M-C', 'M-C').platform, 'Unknown');
});

test('major, community, and ladder merit boundaries order lexicographically', () => {
  assert.ok(
    compareTeams(
      tournamentTeam('worlds', report('Worlds 2026', '9th')),
      tournamentTeam('regional', report('Baltimore Regional 2027', '8th')),
      'M-C'
    ) < 0
  );
  assert.ok(
    compareTeams(
      tournamentTeam('numbered', report('Worlds 2026', '9th', 100)),
      tournamentTeam('topcut', report('Worlds 2026', 'Top cut', 200)),
      'M-C'
    ) < 0
  );
  assert.ok(
    compareTeams(
      tournamentTeam('deeper', report('Worlds 2026', '9th', 100)),
      tournamentTeam('shallower', report('Worlds 2026', '9th', 50)),
      'M-C'
    ) < 0
  );
  const mb2 = ladderTeam('mb2', 'Master Ball 2');
  const champions101 = ladderTeam('c101', 'Reported #101');
  const showdown1 = {
    id: 's1',
    regulation: 'M-C',
    publishedAt: '2026-01-01',
    reports: [{ event: 'Showdown Ladder', rank: 'Reported #1', sourceUrl: '' }],
  };
  assert.ok(compareTeams(mb2, champions101, 'M-C') < 0);
  assert.ok(compareTeams(champions101, showdown1, 'M-C') < 0);
  assert.ok(
    compareTeams(
      tournamentTeam('c100', {
        event: 'Ladder',
        rank: 'Reported #100',
        sourceUrl: '',
      }),
      ladderTeam('c101b', 'Reported #101'),
      'M-C'
    ) < 0
  );
  assert.ok(
    compareTeams(
      tournamentTeam('ratio', report('Event', '4th', 32)),
      tournamentTeam('worse-ratio', report('Event', '8th', 32)),
      'M-C'
    ) < 0
  );
  assert.ok(
    compareTeams(
      tournamentTeam('big-field', report('Event', '8th', 64)),
      tournamentTeam('small-field', report('Event', '8th', 32)),
      'M-C'
    ) < 0
  );
  const d3 = ladderTeam('d3', 'Master Ball 3');
  const d4 = ladderTeam('d4', 'Master Ball 4');
  const unspecified = ladderTeam('unspecified', 'Master Ball');
  assert.ok(compareTeams(d3, d4, 'M-C') < 0);
  assert.ok(compareTeams(d4, unspecified, 'M-C') < 0);
  assert.ok(
    compareTeams(
      ladderTeam('unknown', 'Champion Tier', 'Unknown'),
      ladderTeam('known', 'Master Ball 3'),
      'M-C'
    ) > 0
  );
  assert.equal(
    evidenceGrade(
      evidence(report('World Rankings Open', 'Champion'), 'M-C', 'M-C').level
    ),
    'reported'
  );
  assert.equal(
    evidenceGrade(
      evidence(report('Regional Open Qualifier', 'Champion'), 'M-C', 'M-C')
        .level
    ),
    'reported'
  );
  assert.equal(
    evidence(report('Sunday Showdown #1', '1st'), 'M-C', 'M-C').platform,
    'Tournament'
  );
  assert.equal(
    evidence(report('Intimidators Ladder Tour', 'Champion'), 'M-C', 'M-C')
      .platform,
    'Tournament'
  );
  assert.ok(
    compareTeams(ladderTeam('tier', 'Champion Tier'), showdown1, 'M-C') < 0
  );
});

test('bestEvidence follows merit order, keeps the first of equal merit, and carries the selected entrant count', () => {
  const teamWith = (reports, id = 't') => ({
    id,
    regulation: 'M-C',
    publishedAt: '2026-01-01',
    reports,
  });
  const ladder = report('Champions ranked battles', 'Reported #1');
  const ordinary = report('Event', 'Champion');
  const forward = bestEvidence(teamWith([ordinary, ladder]), 'M-C');
  const reverse = bestEvidence(teamWith([ladder, ordinary]), 'M-C');
  assert.equal(forward.event, 'Champions ranked battles');
  assert.equal(reverse.event, 'Champions ranked battles');
  assert.equal(forward.platform, 'Champions ladder');
  assert.equal(forward.entrants, undefined);

  const equal = bestEvidence(
    teamWith([
      report('Champions ranked battles', 'Master Ball 3'),
      report('Ladder', 'Master Ball 3'),
    ]),
    'M-C'
  );
  assert.equal(equal.event, 'Champions ranked battles');
  const equalReversed = bestEvidence(
    teamWith([
      report('Ladder', 'Master Ball 3'),
      report('Champions ranked battles', 'Master Ball 3'),
    ]),
    'M-C'
  );
  assert.equal(equalReversed.event, 'Ladder');

  const weakerWithEntrants = bestEvidence(
    teamWith([report('Worlds 2026', '9th', 40), ladder]),
    'M-C'
  );
  assert.equal(weakerWithEntrants.event, 'Champions ranked battles');
  assert.equal(weakerWithEntrants.entrants, undefined);

  const selectedMajor = bestEvidence(
    teamWith([
      report('Worlds 2026', '9th', 40),
      report('Champions ranked battles', 'Master Ball 3'),
    ]),
    'M-C'
  );
  assert.equal(selectedMajor.event, 'Worlds 2026');
  assert.equal(selectedMajor.entrants, 40);
  assert.equal(evidenceGrade(bestEvidence(teamWith([]), 'M-C').level), 'none');
});

test('compareTeams reclassifies a cached team when the current regulation changes', () => {
  const unspecified = {
    id: 'u',
    regulation: 'M-C',
    publishedAt: '2026-01-01',
    reports: [
      { event: 'Champions ranked battles', rank: 'Master Ball', sourceUrl: '' },
    ],
  };
  const lower = ladderTeam('a', 'Rank 3');
  assert.ok(compareTeams(unspecified, lower, 'M-C') < 0);
  const afterCurrent = compareTeams(unspecified, lower, 'M-B');
  assert.ok(afterCurrent > 0);
  assert.equal(
    afterCurrent,
    compareTeams(structuredClone(unspecified), structuredClone(lower), 'M-B')
  );
});

test('catalog and original member suggestions use available source teams', () => {
  const suggestionTeam = (id, reports) => ({
    id,
    regulation: 'M-C',
    publishedAt: '2026-01-01',
    reports,
    members: [
      {
        pokemon: 'Pikachu',
        item: 'Light Ball',
        ability: 'Static',
        nature: 'Timid',
        moves: ['Volt Switch', 'Protect'],
        spread: null,
      },
      {
        pokemon: 'Rotom-Wash',
        item: 'Leftovers',
        ability: 'Levitate',
        nature: 'Modest',
        moves: ['Hydro Pump'],
        spread: '31 HP / 4 Def / 31 SpA',
      },
      {
        pokemon: 'Archaludon',
        item: 'Assault Vest',
        ability: 'Stamina',
        nature: 'Modest',
        moves: ['Electro Shot'],
        spread: null,
      },
      {
        pokemon: 'Incineroar',
        item: 'Safety Goggles',
        ability: 'Intimidate',
        nature: 'Adamant',
        moves: ['Fake Out'],
        spread: null,
      },
      {
        pokemon: 'Amoonguss',
        item: 'Rocky Helmet',
        ability: 'Regenerator',
        nature: 'Calm',
        moves: ['Spore'],
        spread: null,
      },
      {
        pokemon: 'Rillaboom',
        item: 'Miracle Seed',
        ability: 'Grassy Surge',
        nature: 'Adamant',
        moves: ['Grassy Glide'],
        spread: null,
      },
    ],
  });
  const control = suggestionTeam('control', [
    { event: 'Champions ranked battles', rank: 'Master Ball 1', sourceUrl: '' },
  ]);
  const pikachu = control.members[0];
  const rotom = control.members[1];

  const full = catalogSuggestions(rotom, [control], 'M-C', [pikachu]);
  assert.ok(full.items.some((entry) => entry.value === 'Leftovers'));
  assert.ok(full.abilities.some((entry) => entry.value === 'Levitate'));
  assert.ok(full.natures.some((entry) => entry.value === 'Modest'));
  assert.ok(full.moves.some((entry) => entry.value === 'Hydro Pump'));

  assert.deepEqual(
    catalogSpreadSuggestions(rotom, [control], 'M-C').map(
      ({ spread, nature }) => ({ spread, nature })
    ),
    [{ spread: '31 HP / 4 Def / 31 SpA', nature: 'Modest' }]
  );
  assert.deepEqual(
    catalogSpreadSuggestions({ ...rotom, nature: 'Timid' }, [control], 'M-C'),
    []
  );

  const originalMember = {
    ...rotom,
    item: 'Choice Specs',
    ability: 'Levitate',
  };
  const withOriginal = catalogSuggestions(
    rotom,
    [],
    'M-C',
    [pikachu],
    originalMember
  );
  assert.ok(
    withOriginal.items.some(
      (entry) => entry.value === 'Choice Specs' && entry.original
    )
  );
});

test('listing reasons name the source and YouTube rows collapse to one watch link', () => {
  const channel = 'https://www.youtube.com/@CybertronVGC';
  const watch = 'https://www.youtube.com/watch?v=abcdefghijk';
  const collection = {
    event: 'CybertronVGC collection',
    rank: '',
    sourceUrl: channel,
  };
  const video = { event: 'CybertronVGC video', rank: '', sourceUrl: watch };
  const reports = [collection, video];
  assert.deepEqual(
    listingReason({ reports, sheetIds: ['MC1'], publishedAt: '2026-10-07' }),
    {
      label: 'Featured by CybertronVGC',
      detail: 'Listed on VGCPastes · Ranked by share date',
    }
  );
  assert.deepEqual(youtubeChannelNames(reports), ['CybertronVGC']);
  assert.deepEqual(
    listingReason({
      reports: [
        {
          event: 'DevonCorp collection',
          rank: '',
          sourceUrl:
            'https://devoncorp.press/resources/38-teams-for-pokemon-champions-regulation-m-a',
        },
      ],
      publishedAt: '',
    }),
    { label: 'Listed by DevonCorp', detail: 'Share date unknown' }
  );
  assert.equal(
    listingReason({
      reports: [],
      sheetIds: ['MC9'],
      publishedAt: '2026-01-01',
    }).label,
    'Listed on VGCPastes'
  );
  assert.equal(listingReason({ reports: [] }).label, 'Listed in the catalog');
  assert.deepEqual(listingReason({ reports: [] }, 'custom'), {
    label: 'Imported by you',
    detail: '',
  });
  assert.equal(
    bestEvidence(
      { reports: [{ event: '', rank: '', sourceUrl: '' }], regulation: 'M-C' },
      'M-C'
    ).none,
    true
  );
  assert.equal(
    bestEvidence(
      {
        reports: [
          {
            event: 'Champions ranked battles',
            rank: 'Master Ball 1',
            sourceUrl: '',
          },
        ],
        regulation: 'M-C',
      },
      'M-C'
    ).none,
    undefined
  );
  const tweet = {
    event: 'Video',
    rank: '',
    sourceUrl: 'https://x.com/a/status/1',
  };
  const ranked = {
    event: 'Regional tournament',
    rank: '1st',
    sourceUrl: watch,
  };
  assert.deepEqual(
    sourceRows([
      collection,
      video,
      { event: 'YouTube video', rank: '', sourceUrl: watch },
      ranked,
      tweet,
    ]),
    [
      { kind: 'youtube', channel: 'CybertronVGC', url: watch, watch: true },
      { kind: 'report', report: ranked },
      { kind: 'report', report: tweet },
    ]
  );
  assert.deepEqual(sourceRows([collection]), [
    { kind: 'youtube', channel: 'CybertronVGC', url: channel, watch: false },
  ]);
  for (const [reports, expected] of [
    [[collection, video], 'Featured by CybertronVGC'],
    [[report('Showdown Ladder', 'Peak #12')], 'Showdown'],
    [[report('Champions ranked battles', 'Master Ball 1')], 'Champions ladder'],
    [[report('Mudkip’s Marsh Pit #6', '1st', 40)], 'Mudkip’s Marsh Pit #6'],
  ])
    assert.equal(sourceName({ reports, regulation: 'M-C' }, 'M-C'), expected);
});

test('unnamed reports are titled by their link', () => {
  for (const [event, sourceUrl, expected] of [
    ['', 'https://x.com/a/status/1?s=46', 'X link'],
    ['', 'https://twitter.com/a/status/1', 'X link'],
    ['', '', 'Event not listed'],
    ['', 'https://youtu.be/abc', 'Event not listed'],
    ['', 'https://netflix.com/a', 'Event not listed'],
    ['Cup', 'https://x.com/a/status/1', 'Cup'],
  ])
    assert.equal(reportTitle({ event, sourceUrl }), expected);
});

test('report tournament ids come from Limitless standings links, including Poch reports', () => {
  const id = '6af80e81ee43ef78914743d7';
  const reportId = (teamId, sourceUrl) =>
    standingsTournamentId(
      reportUrl(teamId, { event: 'Cup', rank: '1st', sourceUrl })
    );
  assert.equal(
    reportId(
      'm-c-1',
      `https://play.limitlesstcg.com/tournament/${id}/standings`
    ),
    id
  );
  assert.equal(reportId(`poch-tournament-${id}-1`, pochUrl), id);
  assert.equal(
    reportId('m-c-1', 'https://example.com/tournament/x/standings'),
    undefined
  );
});
