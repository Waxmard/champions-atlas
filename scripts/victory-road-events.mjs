import { parse } from 'parse5';
import { normalize } from '../src/lib/catalog.ts';
import { pokemonId } from '../src/lib/pokemon-names.ts';
import { collectionEvent } from '../src/lib/source-labels.ts';
import {
  canonicalVictoryPaste,
  cellFor,
  cleanText,
  descendants,
  headerInfo,
  links,
  playerName,
  rowCells,
  speciesRoster,
  tableRows,
  victoryRoadName,
  victoryRoadUrl,
} from './catalog-sources.mjs';
import { supportedRegulations } from './champions-eligibility.mjs';

// ponytail: one season's calendar, add the next URL when the 2028 season opens
const calendarUrl = 'https://victoryroad.pro/2027-season-calendar/';
const firstRegulation = 'M-D';
const lowestPosition = 32;
const eventHeaders = ['#', 'Player', 'Team', 'OTS', 'Replica'];
const collection = collectionEvent(victoryRoadName);
const officialNames = {
  'Latin America International Championships': 'LAIC',
  'Europe International Championships': 'EUIC',
  'North America International Championships': 'NAIC',
};

export function parseCalendar(html) {
  const events = new Map();
  for (const row of descendants(parse(html), (node) => node.tagName === 'tr')) {
    const rowLinks = links(row);
    const url = rowLinks.find(({ href }) =>
      /^https:\/\/victoryroad\.pro\/20\d\d-[a-z0-9-]+\/$/.test(href)
    )?.href;
    const regulation = rowLinks.find(({ href }) =>
      href.includes('/champions-regulations/')
    )?.label;
    if (!url || !/^M-[A-Z]$/.test(regulation ?? '')) continue;
    const slug = url.split('/').at(-2);
    if (slug.includes('global-challenge') || events.has(url)) continue;
    events.set(url, { url, slug, regulation });
  }
  if (!events.size) throw new Error('Victory Road calendar lists no events');
  return [...events.values()];
}

function eventName(document) {
  const match = descendants(document, (node) => node.tagName === 'h1')
    .map((node) => /^(20\d\d) (.+)$/.exec(cleanText(node)))
    .find(Boolean);
  if (!match) throw new Error('Victory Road event heading was not found');
  const [, year, title] = match;
  const name =
    officialNames[title] ??
    title
      .replace(/ Premier Ball League$/, ' PBL')
      .replace(/ Regional Championships$/, ' Regional')
      .replace(/ Special Championships$/, ' SPE');
  return `${name} ${year}`;
}

function placement(position) {
  if (position === 1) return 'Champion';
  if (position === 2) return 'Runner Up';
  return `Top ${2 ** Math.ceil(Math.log2(position))}`;
}

function divisionOf(section, bracket) {
  if (!/Seniors|Juniors/.test(section)) return '';
  const senior = bracket.includes('Senior');
  if (senior === bracket.includes('Junior')) return 'Seniors/Juniors';
  return senior ? 'Seniors' : 'Juniors';
}

export function parseEventPage(html, { url, regulation }) {
  const document = parse(html);
  const event = eventName(document);
  const candidates = [];
  const skipped = [];
  const skip = (reason, pasteUrl = '') =>
    skipped.push({ sourceUrl: url, pasteUrl, reason });
  let section = '';
  let bracket = '';
  for (const node of descendants(document, ({ tagName }) =>
    ['h2', 'h3', 'table'].includes(tagName)
  )) {
    if (node.tagName === 'h2') {
      section = cleanText(node);
      bracket = '';
      continue;
    }
    if (node.tagName === 'h3') {
      bracket = cleanText(node);
      continue;
    }
    const rows = tableRows(node);
    const header = headerInfo(rows, eventHeaders);
    if (!header) continue;
    const division = divisionOf(section, bracket);
    for (const row of rows.slice(header.index + 1)) {
      const cells = rowCells(row);
      const cell = (name) => cellFor(cells, header.columns, name);
      const place = cleanText(cell('#'));
      const position = /^[1-9]\d*$/.test(place) ? Number(place) : null;
      if (position === null) {
        skip('invalid_rank');
        continue;
      }
      if (position > lowestPosition) continue;
      const href = links(cell('OTS'))[0]?.href;
      if (!href) {
        skip('missing_paste');
        continue;
      }
      const pasteUrl = canonicalVictoryPaste(href);
      if (!pasteUrl) {
        skip('unsupported_paste_url', href);
        continue;
      }
      const expectedSpecies = speciesRoster(cell('Team'));
      if (
        expectedSpecies.length !== 6 ||
        new Set(expectedSpecies.map(normalize)).size !== 6
      ) {
        skip('invalid_roster', pasteUrl);
        continue;
      }
      const creator = playerName(cell('Player'));
      const rank = placement(position);
      const owner = `${creator}'${creator.endsWith('s') ? '' : 's'}`;
      candidates.push({
        sourceName: victoryRoadName,
        indexUrl: url,
        name: `${owner} ${event} ${rank} Team${division && ` (${division})`}`,
        creator,
        regulation,
        pasteUrl,
        replicaCode: cleanText(cell('Replica')).replace(/\s+/g, '') || null,
        reports: [
          { event, rank, sourceUrl: url },
          { event: collection, rank: '', sourceUrl: url },
        ],
        expectedSpecies,
        eventEntry: { event, url, position, division },
      });
    }
  }
  return { candidates, skipped };
}

function parsePlayedEvent(html, event) {
  const page = parseEventPage(html, event);
  if (!page.candidates.length) {
    const error = new Error('the page lists no usable teams');
    error.reason = 'no_candidates';
    throw error;
  }
  return page;
}

export const victoryRoadEventsSource = {
  name: 'Victory Road events',
  kind: 'index',
  async fetch({
    fetchCached,
    indexRefresh,
    fullHistory,
    activeRegulations,
    currentRegulation,
    previousTeams,
    noteDegraded,
  }) {
    const wanted = supportedRegulations
      .slice(
        supportedRegulations.indexOf(firstRegulation),
        supportedRegulations.indexOf(currentRegulation) + 1
      )
      .filter((name) => fullHistory || activeRegulations.has(name));
    if (!wanted.length) return { parsed: [], hashTexts: [] };

    const imported = new Map();
    for (const team of previousTeams)
      for (const { event, sourceUrl } of team?.reports ?? [])
        if (
          event === collection &&
          sourceUrl !== victoryRoadUrl &&
          !imported.has(sourceUrl)
        )
          imported.set(sourceUrl, team.regulation);
    const calendar = await fetchCached(
      'vr-calendar.html',
      calendarUrl,
      parseCalendar,
      indexRefresh,
      { optional: true }
    );
    if (calendar === null) {
      if ([...imported.values()].some((name) => wanted.includes(name)))
        throw new Error(
          'Victory Road events: the calendar was not found, but earlier teams came from its events.'
        );
      console.log('Victory Road events: no calendar yet.');
      return { parsed: [], hashTexts: [] };
    }

    const events = parseCalendar(calendar).filter(({ regulation }) =>
      wanted.includes(regulation)
    );
    const listed = new Set(events.map(({ url }) => url));
    for (const [url, regulation] of imported) {
      if (listed.has(url) || !wanted.includes(regulation)) continue;
      events.push({ url, slug: url.split('/').at(-2), regulation });
      noteDegraded(
        'Victory Road events',
        `${url} is no longer on the calendar; its page is still imported.`
      );
    }

    const parsed = [];
    for (const event of events) {
      try {
        const html = await fetchCached(
          `vr-event-${event.slug}.html`,
          event.url,
          (text) => parsePlayedEvent(text, event),
          indexRefresh,
          { optional: true }
        );
        if (html === null)
          throw Object.assign(new Error('the page was not found'), {
            reason: 'not_found',
          });
        parsed.push(parseEventPage(html, event));
      } catch (error) {
        if (imported.has(event.url))
          throw new Error(
            `Victory Road events: ${event.url} failed, but earlier teams came from it (${error.message}).`,
            { cause: error }
          );
        const message = `Victory Road events: skipped ${event.url} (${error.message}).`;
        if (error.reason === 'not_found') console.log(message);
        else if (error.reason !== 'no_candidates')
          noteDegraded('Victory Road events', message);
      }
    }
    return { parsed, hashTexts: [JSON.stringify(parsed)] };
  },
  credits: () => [],
  rows: ({ parsed }) => [
    {
      name: 'Victory Road events',
      source: {
        candidates: parsed.flatMap(({ candidates }) => candidates),
        skipped: parsed.flatMap(({ skipped }) => skipped),
      },
    },
  ],
};

const setsKey = ({ members }) =>
  JSON.stringify(
    members
      .map(({ pokemon, item, ability, moves }) =>
        [
          pokemonId(pokemon),
          normalize(item ?? ''),
          normalize(ability ?? ''),
          ...moves.map(normalize).sort(),
        ].join('|')
      )
      .sort()
  );

function sameResult(team, { event, url, position, division }) {
  const reports = team.reports.filter(
    (report) => report.sourceUrl === url || report.event === event
  );
  if (!reports.length) return false;
  const teamDivision = /\((Seniors|Juniors)\)/.exec(team.name)?.[1];
  if (teamDivision ? !division.includes(teamDivision) : division) return false;
  const ranks = reports.map(({ rank }) => rank).filter(Boolean);
  return (
    !ranks.length ||
    ranks.some(
      (rank) =>
        normalize(rank) === normalize(placement(position)) ||
        Number(/^(\d+)(?:st|nd|rd|th)$/.exec(rank)?.[1]) === position
    )
  );
}

export function foldEventTeams(sheetTeams, publicTeams, candidates) {
  const entries = publicTeams
    .map((team) => ({
      team,
      entry: candidates.find(
        ({ pasteUrl, eventEntry }) =>
          pasteUrl === team.pasteUrl &&
          team.reports.some(
            ({ event, sourceUrl }) =>
              event === collection && sourceUrl === eventEntry.url
          )
      )?.eventEntry,
    }))
    .filter(({ entry }) => entry)
    .sort((left, right) => left.entry.position - right.entry.position);
  const matches = new Map();
  for (const { team, entry } of entries) {
    const key = setsKey(team);
    const sheetTeam = sheetTeams.find(
      (candidate) =>
        !matches.has(candidate) &&
        candidate.regulation === team.regulation &&
        sameResult(candidate, entry) &&
        setsKey(candidate) === key
    );
    if (sheetTeam) matches.set(sheetTeam, { team, url: entry.url });
  }
  const folded = new Set([...matches.values()].map(({ team }) => team));
  const foldedIds = new Set([...folded].map(({ id }) => id));
  const merge = (sheetTeam) => {
    const match = matches.get(sheetTeam);
    if (!match) return sheetTeam;
    const copies = publicTeams.filter(
      (team) => team.id === match.team.id && !folded.has(team)
    );
    const reports = [
      ...sheetTeam.reports,
      { event: collection, rank: '', sourceUrl: match.url },
      ...copies.flatMap((team) => team.reports),
    ];
    return {
      ...sheetTeam,
      replicaCode:
        [sheetTeam, match.team, ...copies].find(
          ({ replicaCode }) => replicaCode
        )?.replicaCode ?? null,
      reports: [
        ...new Map(
          reports.map((report) => [JSON.stringify(report), report])
        ).values(),
      ],
      mergedIds: [...(sheetTeam.mergedIds ?? []), match.team.id],
    };
  };
  return {
    teams: [
      ...sheetTeams.map(merge),
      ...publicTeams.filter((team) => !foldedIds.has(team.id)),
    ],
    foldedIds: [...foldedIds],
  };
}
