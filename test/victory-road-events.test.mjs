import assert from 'node:assert/strict';
import test from 'node:test';
import {
  foldEventTeams,
  parseCalendar,
  parseEventPage,
  victoryRoadEventsSource,
} from '../scripts/victory-road-events.mjs';
import { victoryRoadName } from '../scripts/catalog-sources.mjs';
import { collectionEvent } from '../src/lib/source-labels.ts';
import {
  eventPage,
  eventRow,
  eventTable,
  rosterHtml,
  vrRoster,
} from './fixtures/catalog-import.mjs';

const url = 'https://victoryroad.pro/2027-singapore-pbl/';
const event = 'Singapore PBL 2027';
const paste = (id) => `https://www.vrpastes.com/${id}`;

function fetchEvents(fetchCached, importedRegulation) {
  const degraded = [];
  const result = victoryRoadEventsSource.fetch({
    fetchCached,
    activeRegulations: new Set(['M-D']),
    currentRegulation: 'M-D',
    previousTeams: importedRegulation
      ? [
          {
            regulation: importedRegulation,
            reports: [
              { event: collectionEvent(victoryRoadName), sourceUrl: url },
            ],
          },
        ]
      : [],
    noteDegraded: (name, message) => degraded.push({ name, message }),
  });
  return result.then(({ parsed }) => ({ parsed, degraded }));
}

test('a missing calendar stops the run only when open-regulation teams came from it', async () => {
  await assert.rejects(
    fetchEvents(async () => null, 'M-D'),
    /calendar was not found/
  );
  assert.deepEqual(await fetchEvents(async () => null, 'M-C'), {
    parsed: [],
    degraded: [],
  });
});

test('a new event page that fails is reported, but a missing or unplayed one is not', async () => {
  const calendar = `<table><tr><td><a href="${url}">Singapore</a></td><td><a href="https://victoryroad.pro/champions-regulations/">M-D</a></td></tr></table>`;
  const run = (page) =>
    fetchEvents(async (name, address, validate) => {
      if (name === 'vr-calendar.html') return calendar;
      const html = page();
      if (html !== null) validate(html);
      return html;
    });

  const failed = await run(() => {
    throw new Error('500 fetching page');
  });
  assert.equal(failed.degraded.length, 1);
  assert.equal(failed.degraded[0].name, 'Victory Road events');
  assert.match(failed.degraded[0].message, /500 fetching page/);
  assert.equal((await run(() => '<p>New layout</p>')).degraded.length, 1);
  assert.deepEqual((await run(() => null)).degraded, []);
  assert.deepEqual((await run(() => eventPage(''))).degraded, []);
});

test('the season calendar keeps dated Champions events and drops the rest', () => {
  const row = (slug, regulation) =>
    `<tr><td><a href="https://victoryroad.pro/${slug}/"><b>Event</b></a></td>` +
    `<td><a href="https://victoryroad.pro/champions-regulations/"><b>${regulation}</b></a><i><br></i>OTS</td></tr>`;
  const table = (...rows) => `<table>${rows.join('')}</table>`;

  assert.deepEqual(
    parseCalendar(
      table(
        row('2027-singapore-pbl', 'M-D'),
        row('2027-worlds', 'TBD'),
        row('2027-global-challenge-iii', 'M-D')
      )
    ),
    [{ url, slug: '2027-singapore-pbl', regulation: 'M-D' }]
  );
  assert.throws(
    () => parseCalendar(table(row('2027-worlds', 'TBD'))),
    /calendar lists no events/
  );
});

test('event pages give labelled placings for every division and count unusable rows', () => {
  const parsed = parseEventPage(
    eventPage(
      '<h3>Top 8</h3>' +
        eventTable([
          eventRow(1, 'Jude Lee', paste('AAAAAAA1'), 'AB1<br>CD2'),
          eventRow(2, 'Ellis', paste('AAAAAAA2')),
          eventRow(3, 'Melvin Keh', ''),
          eventRow('–', 'Unplaced', paste('AAAAAAA9')),
          eventRow(4, 'Elsewhere', 'https://example.test/team'),
          eventRow(5, 'Short', paste('AAAAAAA8'), '', vrRoster.slice(1)),
        ]) +
        '<h3>Top 64</h3>' +
        eventTable([
          eventRow(9, 'Nine', paste('AAAAAAA3')),
          eventRow(32, 'Last', paste('AAAAAAA4')),
          eventRow(33, 'Too Low', ''),
        ]) +
        '<h2>Teams and results - Seniors &amp; Juniors</h2>' +
        '<h3>Senior Top 8</h3>' +
        eventTable([eventRow(8, 'Sam', paste('AAAAAAA5'))]) +
        '<h3>Junior Champion</h3>' +
        eventTable([eventRow(1, 'June', paste('AAAAAAA7'))]) +
        '<h3>Senior/Junior Top 2</h3>' +
        eventTable([eventRow(2, 'Isaac T.', paste('AAAAAAA6'))])
    ),
    { url, regulation: 'M-D' }
  );

  assert.deepEqual(
    parsed.candidates.map(({ name }) => name),
    [
      `Jude Lee's ${event} Champion Team`,
      `Ellis' ${event} Runner Up Team`,
      `Nine's ${event} Top 16 Team`,
      `Last's ${event} Top 32 Team`,
      `Sam's ${event} Top 8 Team (Seniors)`,
      `June's ${event} Champion Team (Juniors)`,
      `Isaac T.'s ${event} Runner Up Team (Seniors/Juniors)`,
    ]
  );
  assert.equal(parsed.candidates[0].replicaCode, 'AB1CD2');
  assert.equal(parsed.candidates[1].replicaCode, null);
  assert.deepEqual(parsed.candidates[0].reports, [
    { event, rank: 'Champion', sourceUrl: url },
    { event: 'Victory Road collection', rank: '', sourceUrl: url },
  ]);
  assert.deepEqual(
    parsed.skipped.map(({ reason }) => reason),
    ['missing_paste', 'invalid_rank', 'unsupported_paste_url', 'invalid_roster']
  );

  assert.deepEqual(
    parseEventPage(
      eventPage(
        `<table><tr><th>#</th><th>Player</th></tr><tr><td>1</td><td>${rosterHtml(vrRoster)}</td></tr></table>`
      ),
      { url, regulation: 'M-D' }
    ),
    { candidates: [], skipped: [] }
  );
  assert.throws(
    () => parseEventPage('<h1>Not found</h1>', { url, regulation: 'M-D' }),
    /heading was not found/
  );
});

const members = (overrides = {}) =>
  vrRoster.map((pokemon, index) => ({
    pokemon,
    item: `Item ${index}`,
    ability: 'Ability',
    moves: ['Protect', 'Fake Out', 'Facade', 'Yawn'],
    nature: 'Modest',
    spread: null,
    ...(index ? {} : overrides),
  }));
const sheetTeam = (id, rank, overrides = {}) => ({
  id,
  name: `${id}'s ${event} ${rank} Team`,
  regulation: 'M-D',
  pasteUrl: `https://pokepast.es/${id}`,
  replicaCode: null,
  reports: [
    { event, rank, sourceUrl: `https://x.com/${id}` },
    { event, rank: '', sourceUrl: url },
  ],
  members: members({ nature: 'Quiet', spread: '32 HP' }).reverse(),
  ...overrides,
});
const eventEntry = (id, position, { division = '', ...overrides } = {}) => {
  const pasteUrl = paste(id);
  return {
    candidate: { pasteUrl, eventEntry: { event, url, position, division } },
    team: {
      id,
      name: id,
      regulation: 'M-D',
      pasteUrl,
      replicaCode: `CODE-${id}`,
      reports: [
        { event, rank: 'any', sourceUrl: url },
        { event: 'Victory Road collection', rank: '', sourceUrl: url },
      ],
      members: members({ moves: ['Yawn', 'Facade', 'Fake Out', 'Protect'] }),
      ...overrides,
    },
  };
};
const fold = (sheetTeams, entries) =>
  foldEventTeams(
    sheetTeams,
    entries.map(({ team }) => team),
    entries.map(({ candidate }) => candidate)
  );

test('an event team folds into the sheet team with the same sets and placing', () => {
  const original = sheetTeam('sheet', 'Top 8');
  const { teams, foldedIds } = fold([original], [eventEntry('event', 6)]);

  assert.deepEqual(foldedIds, ['event']);
  assert.deepEqual(teams, [
    {
      ...original,
      replicaCode: 'CODE-event',
      reports: [
        ...original.reports,
        { event: 'Victory Road collection', rank: '', sourceUrl: url },
      ],
      mergedIds: ['event'],
    },
  ]);
  assert.deepEqual(
    fold([sheetTeam('sheet', '6th')], [eventEntry('event', 6)]).foldedIds,
    ['event']
  );
});

test('folding removes every copy of the event team and keeps its reports', () => {
  const original = sheetTeam('sheet', 'Top 8');
  const matched = eventEntry('event', 6, { replicaCode: null });
  const tweet = { event: 'X post', rank: '', sourceUrl: 'https://x.com/a' };
  const replicaPage = {
    event: 'Victory Road collection',
    rank: '',
    sourceUrl: 'https://victoryroad.pro/champions-replica/',
  };
  const copy = {
    ...matched.team,
    replicaCode: 'CODE-copy',
    reports: [tweet, replicaPage, tweet],
  };
  const { teams, foldedIds } = foldEventTeams(
    [original],
    [matched.team, copy],
    [matched.candidate]
  );
  assert.deepEqual(foldedIds, ['event']);
  assert.deepEqual(teams, [
    {
      ...original,
      replicaCode: 'CODE-copy',
      reports: [
        ...original.reports,
        { event: 'Victory Road collection', rank: '', sourceUrl: url },
        tweet,
        replicaPage,
      ],
      mergedIds: ['event'],
    },
  ]);
});

test('players sharing identical sets fold by placing, one event team each', () => {
  const { teams, foldedIds } = fold(
    [sheetTeam('low', 'Top 16'), sheetTeam('high', 'Champion')],
    [eventEntry('tenth', 10), eventEntry('first', 1), eventEntry('ninth', 9)]
  );
  assert.deepEqual(
    teams.map(({ id, mergedIds }) => [id, mergedIds]),
    [
      ['low', ['ninth']],
      ['high', ['first']],
      ['tenth', undefined],
    ]
  );
  assert.deepEqual(foldedIds.sort(), ['first', 'ninth']);
});

test('a different division, move, regulation, or event keeps both teams', () => {
  const senior = sheetTeam('senior', 'Top 8', {
    name: `Sam's ${event} Top 8 Team (Seniors)`,
  });
  const cases = [
    [senior, eventEntry('event', 6)],
    [
      sheetTeam('sheet', 'Top 8'),
      eventEntry('event', 6, { division: 'Seniors' }),
    ],
    [senior, eventEntry('event', 6, { division: 'Juniors' })],
    [
      sheetTeam('sheet', 'Top 8', {
        members: members({ moves: ['Protect', 'Fake Out', 'Facade', 'Rest'] }),
      }),
      eventEntry('event', 6),
    ],
    [
      sheetTeam('sheet', 'Top 8', { regulation: 'M-C' }),
      eventEntry('event', 6),
    ],
    [
      sheetTeam('sheet', 'Top 8', {
        reports: [{ event: 'Other Cup', rank: 'Top 8', sourceUrl: '' }],
      }),
      eventEntry('event', 6),
    ],
  ];
  for (const [sheet, entry] of cases)
    assert.deepEqual(fold([sheet], [entry]), {
      teams: [sheet, entry.team],
      foldedIds: [],
    });

  assert.deepEqual(
    fold([senior], [eventEntry('event', 6, { division: 'Seniors/Juniors' })])
      .foldedIds,
    ['event']
  );
});
