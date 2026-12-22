import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'parse5';
import { battleSpecies, resolveBattleForm } from '../src/lib/battle-forms.ts';
import { canonicalName } from '../src/lib/canonical-names.ts';
import {
  normalize,
  pochStandingsUrl,
  pochTournamentId,
  reportUrl,
} from '../src/lib/catalog.ts';
import {
  collectionEvent,
  pochName,
  pochUrl,
} from '../src/lib/source-labels.ts';
import { exportPaste, setText } from '../src/lib/workbench.ts';
import { isObject as object, reasonError } from './catalog-sources.mjs';
import {
  supportedRegulations,
  teamEligibilityError,
} from './champions-eligibility.mjs';
import {
  regulationFromVideoDate,
  regulationTokens,
} from './youtube-admission.mjs';

const publishedAliases = Object.fromEntries(
  [
    ['Floette', 'Floette-Eternal'],
    ['Eternal Flower Floette', 'Floette-Eternal'],
    ['Hisuian Arcanine', 'Arcanine-Hisui'],
    ['Hisuian Goodra', 'Goodra-Hisui'],
    ['Hisuian Samurott', 'Samurott-Hisui'],
    ['Hisuian Typhlosion', 'Typhlosion-Hisui'],
    ['Hisuian Zoroark', 'Zoroark-Hisui'],
    ['Alolan Ninetales', 'Ninetales-Alola'],
    ['Galarian Slowking', 'Slowking-Galar'],
    ['Wash Rotom', 'Rotom-Wash'],
    ['Heat Rotom', 'Rotom-Heat'],
    ['Paldean Tauros Aqua Breed', 'Tauros-Paldea-Aqua'],
    ['Tatsugiri Droopy Form', 'Tatsugiri-Droopy'],
    ['Tatsugiri Stretchy Form', 'Tatsugiri-Stretchy'],
  ].map(([published, resolved]) => [normalize(published), resolved])
);

const fail = reasonError(pochName);

export const pochSource = {
  name: pochName,
  kind: 'direct',
  async fetch(ctx) {
    const { fetchCached, indexRefresh } = ctx;
    const html = await fetchCached(
      'poch-leaderboard.html',
      pochUrl,
      parsePoch,
      indexRefresh
    );
    const live = eventsOf(sourceData(html).entries);
    const stored = storedEvents(ctx);
    for (const id of live.keys()) stored.delete(id);
    const standings = new Map();
    let budget = 40;
    for (const [id, event] of [...live, ...stored]) {
      const name = `limitless-standings-${id}.json`;
      const missing = !existsSync(join(ctx.cache, name));
      let refresh =
        indexRefresh &&
        live.has(id) &&
        Date.now() - Date.parse(event.date) < 3 * 86400000;
      if (!ctx.offline && (refresh || missing)) {
        if (budget > 0) budget--;
        else if (missing) continue;
        else refresh = false;
      }
      const load = async (refresh) => {
        try {
          const text = await fetchCached(
            name,
            `https://play.limitlesstcg.com/api/tournaments/${id}/standings`,
            parseStandings,
            refresh,
            { optional: true }
          );
          if (text !== null) standings.set(id, parseStandings(text));
          return true;
        } catch (error) {
          console.warn(
            `Limitless standings for ${id} unavailable: ${error.message}`
          );
          budget = 0;
          return false;
        }
      };
      if (!(await load(refresh)) && refresh && !missing) await load(false);
    }
    const waiting = live.size + stored.size - standings.size;
    if (waiting)
      console.log(
        `Limitless standings: ${standings.size} loaded, ${waiting} waiting for a later run.`
      );
    return {
      html,
      standings,
      stored,
      hashTexts: [html, JSON.stringify([...standings])],
    };
  },
  credits: () => [
    { name: pochName, url: pochUrl },
    { name: 'Limitless', url: 'https://play.limitlesstcg.com/tournaments' },
  ],
  teams({ html, standings, stored }, { canonicalNames }) {
    const parsed = parsePoch(html, canonicalNames, standings);
    for (const [id, event] of stored) {
      if (!standings.has(id)) continue;
      for (const row of standingsEntries(event, standings.get(id))) {
        try {
          parsed.teams.push(catalogTeam(row, true, canonicalNames));
        } catch (error) {
          parsed.skipped.push({
            id: row.id,
            source: 'entries',
            reason: error.reason || 'invalid_record',
            message: error.message,
          });
        }
      }
    }
    return parsed;
  },
};

export function parseStandings(text) {
  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    rows = null;
  }
  if (!Array.isArray(rows) || !rows.every(object))
    fail('invalid_source', 'Standings must be an array of player records');
  return rows;
}

function eventsOf(entries) {
  const events = new Map();
  for (const row of entries) {
    const id =
      typeof row?.id === 'string' &&
      pochTournamentId(`poch-tournament-${row.id}`);
    if (id && !events.has(id))
      events.set(id, {
        id,
        event: row.event,
        date: row.date,
        format: row.format,
        rule: row.rule,
        players: row.players,
      });
  }
  return events;
}

function storedEvents({
  previousTeams,
  fullHistory,
  currentRegulation,
  activeRegulations,
}) {
  const events = new Map();
  if (fullHistory) return events;
  for (const team of previousTeams) {
    const id = typeof team?.id === 'string' && pochTournamentId(team.id);
    if (
      !id ||
      events.has(id) ||
      team.regulation === currentRegulation ||
      !activeRegulations.has(team.regulation)
    )
      continue;
    events.set(id, {
      id,
      event: team.reports?.[0]?.event,
      date: team.publishedAt,
      format: team.regulation,
      rule: team.format === 'singles' ? 'single' : 'double',
      players: team.reports?.[0]?.entrants,
    });
  }
  return events;
}

function standingsEntries(event, rows) {
  const byPlacing = new Map();
  for (const row of rows)
    if (
      Number.isSafeInteger(row.placing) &&
      row.placing >= 1 &&
      row.placing <= 8 &&
      Array.isArray(row.decklist) &&
      !byPlacing.has(row.placing)
    )
      byPlacing.set(row.placing, row);
  return [...byPlacing.values()]
    .sort((a, b) => a.placing - b.placing)
    .map((row) => ({
      ...event,
      id: `${event.id}-${row.placing}`,
      placement: row.placing,
      player: row.name,
      team: row.decklist.map((member) => ({
        en: member?.name,
        name: member?.name,
        item: member?.item,
        ability: member?.ability,
        nature: member?.nature,
        moves: member?.attacks,
      })),
    }));
}

function sourceData(html) {
  if (typeof html !== 'string') fail('invalid_source', 'HTML must be a string');
  const chunks = [];
  function walk(node) {
    if (
      node.tagName === 'script' &&
      !node.attrs.some((a) => a.name === 'src')
    ) {
      const script = node.childNodes.map((child) => child.value || '').join('');
      if (script.includes('self.__next_f.push')) {
        const match = /^\s*self\.__next_f\.push\((.*)\)\s*;?\s*$/s.exec(script);
        let argument;
        try {
          argument = match && JSON.parse(match[1]);
        } catch {
          fail('invalid_source', 'Malformed Flight push argument');
        }
        if (!Array.isArray(argument) || !Number.isInteger(argument[0]))
          fail('invalid_source', 'Malformed Flight push argument');
        if (argument[0] === 1) {
          if (argument.length !== 2 || typeof argument[1] !== 'string')
            fail('invalid_source', 'Flight type-1 payload must be a string');
          chunks.push(argument[1]);
        }
      }
    }
    for (const child of node.childNodes || []) walk(child);
  }
  walk(parse(html));
  let container;
  function locate(value) {
    if (!value || typeof value !== 'object') return;
    if (
      object(value) &&
      Object.hasOwn(value, 'entries') &&
      Object.hasOwn(value, 'x')
    ) {
      if (!Array.isArray(value.entries) || !Array.isArray(value.x))
        fail('invalid_source', 'entries and x must both be arrays');
      const next = { entries: value.entries, x: value.x };
      if (container && !isDeepStrictEqual(container, next))
        fail('invalid_source', 'Conflicting data containers');
      container = next;
    }
    for (const child of Object.values(value)) locate(child);
  }
  for (const line of chunks.join('').split('\n')) {
    if (!line.trim()) continue;
    const match = /^[a-f0-9]*:(.*)$/i.exec(line);
    if (!match) fail('invalid_source', 'Malformed Flight record');
    const payload = match[1].trim();
    if (!/^[[{]/.test(payload)) continue;
    let value;
    try {
      value = JSON.parse(payload);
    } catch {
      fail('invalid_source', 'Malformed Flight JSON record');
    }
    locate(value);
  }
  if (!container)
    fail('invalid_source', 'Missing entries and x data container');
  return container;
}

const singleLine = (value) =>
  [...value].every(
    (char) => char.charCodeAt(0) > 31 && char.charCodeAt(0) !== 127
  );

function text(value, field, required = false) {
  if (value === undefined || value === null) {
    if (required) fail('invalid_field', `${field} is required`);
    return null;
  }
  if (typeof value !== 'string' || !singleLine(value))
    fail('invalid_field', `${field} must be a single-line string`);
  if (value.trim().startsWith('$'))
    fail('invalid_field', `${field} contains an unresolved Flight reference`);
  if (!value.trim()) {
    if (required) fail('invalid_field', `${field} is required`);
    return null;
  }
  return value;
}

function position(value, field, zeroUnknown = false) {
  if (value === undefined || value === null || (zeroUnknown && value === 0))
    return null;
  if (!Number.isSafeInteger(value) || value <= 0)
    fail('invalid_position', `${field} must be a positive safe integer`);
  return value;
}

function publishedDate(value) {
  const date = text(value, 'date');
  if (!date) return '';
  const day = date.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(date)) ||
    !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    fail('invalid_date', 'date must contain a valid published calendar date');
  return day;
}

function postUrl(value) {
  const original = text(value, 'postUrl', true);
  let url;
  try {
    url = new URL(original);
  } catch {
    fail('invalid_url', 'postUrl must be an HTTPS X/Twitter URL');
  }
  if (
    original !== original.trim() ||
    original.includes('\\') ||
    !/^https:\/\//i.test(original) ||
    /^https:\/\/[^/?#]*@/i.test(original) ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    ![
      'x.com',
      'www.x.com',
      'twitter.com',
      'www.twitter.com',
      'mobile.twitter.com',
    ].includes(url.hostname)
  )
    fail(
      'invalid_url',
      'postUrl must be an HTTPS X/Twitter URL without credentials'
    );
  return original;
}

function ordinal(value) {
  if (!value) return '';
  const suffix =
    value % 100 >= 11 && value % 100 <= 13
      ? 'th'
      : { 1: 'st', 2: 'nd', 3: 'rd' }[value % 10] || 'th';
  return `${value}${suffix}`;
}

function membersFrom(rows, tournament, canonicalNames) {
  if (!Array.isArray(rows) || rows.length !== 6)
    fail('invalid_roster', 'Roster must contain exactly six members');
  const members = rows.map((row, index) => {
    if (!object(row))
      fail('invalid_member', `Member ${index + 1} must be an object`);
    let pokemon =
      (tournament && text(row.en, 'member.en')) ||
      text(row.name, 'member.name', true);
    pokemon = publishedAliases[normalize(pokemon)] || pokemon;
    const gender = text(row.gender, 'member.gender');
    if (gender && !['F', 'M'].includes(gender))
      fail('invalid_member', 'member.gender must be F, M, or unknown');
    if (gender === 'F' && battleSpecies(`${pokemon}-F`)) pokemon += '-F';
    const item = text(row.item, 'member.item');
    const ability = text(row.ability, 'member.ability');
    const member = {
      pokemon,
      item: item && canonicalName('item', item),
      ability: ability && canonicalName('ability', ability),
      moves: [],
      nature: text(row.nature, 'member.nature'),
      spread: null,
    };
    if (row.moves !== undefined && row.moves !== null) {
      if (!Array.isArray(row.moves) || row.moves.length > 4)
        fail(
          'invalid_moves',
          'member.moves must be an array of at most four moves'
        );
      member.moves = row.moves.map((move) =>
        canonicalName('move', text(move, 'member.move', true))
      );
      if (new Set(member.moves.map(normalize)).size !== member.moves.length)
        fail('invalid_moves', 'member.moves contains duplicates');
    }
    const form = resolveBattleForm(member);
    if (form.error) fail('unresolved_species', form.error);
    member.pokemon =
      canonicalNames.get(normalize(form.pokemon)) || form.pokemon;
    member.set = setText(member);
    return member;
  });
  if (new Set(members.map((member) => normalize(member.pokemon))).size !== 6)
    fail('invalid_roster', 'Roster contains duplicate canonical species');
  return members;
}

export function relinkPochTeam(team) {
  if (
    typeof team?.id !== 'string' ||
    !team.id.startsWith('poch-') ||
    !Array.isArray(team.reports)
  )
    return team;
  return {
    ...team,
    reports: team.reports.map((report) =>
      typeof report?.sourceUrl === 'string'
        ? { ...report, sourceUrl: reportUrl(team.id, report) }
        : report
    ),
  };
}

function catalogTeam(row, tournament, canonicalNames) {
  const publishedAt = publishedDate(row.date);
  const members = membersFrom(
    tournament ? row.team : row.mons,
    tournament,
    canonicalNames
  );
  const singles = row.rule === 'single';
  const reports = [];
  let creator;
  let name;
  let replicaCode = null;
  let regulation = tournament ? row.format : 'Unknown';
  let regulationInference;
  if (tournament) {
    creator = text(row.player, 'player', true);
    const event = text(row.event, 'event', true);
    const placement = position(row.placement, 'placement', true);
    const entrants = position(row.players, 'players', true);
    if (placement && entrants && placement > entrants)
      fail('invalid_position', 'placement cannot exceed players');
    name = `${creator} — ${event}`;
    reports.push({
      event,
      rank: ordinal(placement),
      sourceUrl: pochStandingsUrl(`poch-tournament-${row.id}`),
      ...(entrants && { entrants }),
    });
  } else {
    const displayName = text(row.displayName, 'displayName');
    const handle = text(row.handle, 'handle');
    creator = displayName || handle;
    if (!creator) fail('invalid_field', 'displayName or handle is required');
    name =
      text(row.teamName, 'teamName') ||
      `${creator} — Champions ${singles ? 'singles' : 'doubles'} team`;
    replicaCode = text(row.code, 'code');
    const sourceUrl = postUrl(row.postUrl);
    const event = text(row.event, 'event');
    const place = position(row.place, 'place', true);
    const rank = position(row.rank, 'rank');
    const tier = text(row.tier, 'tier');
    const tierRank = position(row.tierRank, 'tierRank');
    const rating = row.rating;
    if (
      rating !== undefined &&
      rating !== null &&
      (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0)
    )
      fail('invalid_rating', 'rating must be a finite positive number');
    if (event) {
      reports.push({ event, rank: ordinal(place || rank), sourceUrl });
    } else {
      const inferred = singles && regulationFromVideoDate(row.date);
      if (inferred) {
        regulation = inferred;
        regulationInference = {
          method: 'post-date',
          publishedAt: row.date,
          sourceUrl,
        };
      }
      if (rank)
        reports.push({
          event: 'Champions ranked battles',
          rank: `Reported #${rank}`,
          sourceUrl,
        });
      if (tier)
        reports.push({
          event: 'Champions ranked battles',
          rank: tier + (tierRank ? ` Rank ${tierRank}` : ''),
          sourceUrl,
        });
      if (rating !== undefined && rating !== null)
        reports.push({
          event: 'Champions ranked battles',
          rank: `${rating} rating`,
          sourceUrl,
        });
      if (!reports.length)
        reports.push({
          event: 'Champions ranked battles',
          rank: '',
          sourceUrl,
        });
    }
  }
  reports.push({ event: collectionEvent(pochName), rank: '', sourceUrl: '' });
  return {
    id: `poch-${tournament ? 'tournament' : 'x'}-${row.id}`,
    sheetIds: [],
    name,
    creator,
    regulation,
    publishedAt,
    pasteUrl: '',
    replicaCode,
    replicaStatus: '',
    reports,
    members,
    paste: members.some(
      (member) =>
        member.item || member.ability || member.nature || member.moves.length
    )
      ? exportPaste(members)
      : null,
    pasteNotes: null,
    ...(regulationInference && { regulationInference }),
    ...(singles && { format: 'singles' }),
  };
}

function eventRegulation(entries) {
  const named = [
    ...new Set(regulationTokens(entries[0].reports[0].event)),
  ].filter((name) => supportedRegulations.includes(name));
  if (named.length === 1) return named[0];
  const admitted = (regulation) =>
    entries.filter((team) => !teamEligibilityError({ ...team, regulation }))
      .length;
  let best = entries[0].regulation;
  for (const regulation of supportedRegulations)
    if (admitted(regulation) > admitted(best)) best = regulation;
  return best;
}

export function parsePoch(html, canonicalNames = new Map(), standings) {
  const data = sourceData(html);
  const teams = [];
  const skipped = [];
  if (standings) {
    const events = eventsOf(data.entries);
    for (const id of events.keys())
      if (!standings.has(id))
        skipped.push({
          id,
          source: 'entries',
          reason: 'standings_unavailable',
        });
    for (const row of data.entries) {
      const id =
        typeof row?.id === 'string' &&
        pochTournamentId(`poch-tournament-${row.id}`);
      if (!id)
        skipped.push({
          id: row?.id ?? '',
          source: 'entries',
          reason: 'standings_unavailable',
        });
    }
    data.entries = [...events]
      .filter(([id]) => standings.has(id))
      .flatMap(([id, event]) => standingsEntries(event, standings.get(id)));
  }
  const seen = new Map();
  let supported = 0;
  let invalidDiscriminators = false;
  for (const [source, rows] of Object.entries(data)) {
    const tournament = source === 'entries';
    for (const row of rows) {
      let admitted = false;
      try {
        if (
          !object(row) ||
          typeof row.id !== 'string' ||
          !/^[A-Za-z0-9_-]{1,128}$/.test(row.id)
        )
          fail(
            'invalid_id',
            'Record id must contain 1–128 ASCII letters, digits, underscores, or hyphens'
          );
        const key = `${source}/${row.id}`;
        if (seen.has(key)) {
          if (!isDeepStrictEqual(seen.get(key), row))
            fail('conflicting_id', `Conflicting records for ${key}`);
          continue;
        }
        seen.set(key, row);
        if (!['single', 'double'].includes(row.rule))
          fail('invalid_rule', 'Record rule must be single or double');
        if (tournament) {
          const format = text(row.format, 'format', true);
          if (!supportedRegulations.includes(format)) {
            skipped.push({ id: row.id, source, reason: 'unsupported_format' });
            continue;
          }
        }
        admitted = true;
        supported++;
        teams.push(catalogTeam(row, tournament, canonicalNames));
      } catch (error) {
        if (error.reason === 'conflicting_id') throw error;
        if (!admitted) invalidDiscriminators = true;
        skipped.push({
          id: row?.id ?? '',
          source,
          reason: error.reason || 'invalid_record',
          message: error.message,
        });
      }
    }
  }
  const events = Map.groupBy(
    teams.filter((team) => team.id.startsWith('poch-tournament-')),
    (team) => team.id.replace(/-\d+$/, '')
  );
  for (const entries of events.values()) {
    const regulation = eventRegulation(entries);
    for (const team of entries) team.regulation = regulation;
  }
  if (supported && !teams.length)
    fail('invalid_source', 'Every supported record was rejected');
  if (!supported && invalidDiscriminators)
    fail(
      'invalid_source',
      'No supported records and malformed admission discriminators'
    );
  return { teams, skipped };
}
