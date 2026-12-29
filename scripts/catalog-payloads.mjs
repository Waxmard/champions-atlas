import { createHash } from 'node:crypto';
import { battleSpecies, resolveBattleForm } from '../src/lib/battle-forms.ts';
import { normalize } from '../src/lib/catalog.ts';
import { vgcPastesName } from '../src/lib/source-labels.ts';
import { parseVrPaste } from './catalog-sources.mjs';
import { parsePaste } from '../src/lib/paste.ts';
import { formId, lookAlikeId, pokemonId } from '../src/lib/pokemon-names.ts';
import { assetSlug as slug } from './sync-assets.mjs';
import { reportsWithLadderNotes } from './catalog-results.mjs';
import { supportedRegulations } from './champions-eligibility.mjs';

function errorWithReason(reason, message) {
  const error = new Error(message);
  error.reason = reason;
  return error;
}

const isVrPasteUrl = (value) => value.startsWith('https://www.vrpastes.com/');
const vrPasteApi = (id) =>
  `https://vrpaste-backend.vercel.app/api/paste/${id}?lang=english`;

function validateProviderJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw errorWithReason(
      'invalid_payload',
      'Provider payload is not a JSON object'
    );
}

export const championRegulation = (value) => {
  if (typeof value !== 'string') return null;
  const text = normalize(value);
  return (
    /vgcregulation(?:set)?([a-z]{2})$/.exec(text)?.[1] ??
    /champions.*reg([a-z]{2})$/.exec(text)?.[1] ??
    null
  );
};

async function loadVictoryRoadPayload(candidate, fetchCached) {
  const id = candidate.pasteUrl.split('/').at(-1);
  let text;
  try {
    text = await fetchCached(
      `vr-${id}.json`,
      vrPasteApi(id),
      validateProviderJson
    );
  } catch (error) {
    throw error.reason
      ? error
      : errorWithReason('paste_unavailable', error.message);
  }
  try {
    return { ...parseVrPaste(JSON.parse(text)), provider: 'victory-road' };
  } catch (error) {
    throw error.reason
      ? error
      : errorWithReason('invalid_payload', `Invalid VR payload: ${id}`);
  }
}

async function loadPokepastePayload(candidate, fetchCached) {
  const key = candidate.pasteUrl.split('/').at(-1);
  let text;
  try {
    text = await fetchCached(
      `${key}.json`,
      `${candidate.pasteUrl}/json`,
      validateProviderJson
    );
  } catch (error) {
    throw error.reason
      ? error
      : errorWithReason('paste_unavailable', error.message);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw errorWithReason('invalid_payload', `Invalid paste payload: ${key}`);
  }
  return {
    paste: data.paste,
    notes: data.notes,
    publishedAt: '',
    provider: 'pokepaste',
    title: data.title,
  };
}

export function loadIndexPaste(candidate, fetchCached) {
  return isVrPasteUrl(candidate.pasteUrl)
    ? loadVictoryRoadPayload(candidate, fetchCached)
    : loadPokepastePayload(candidate, fetchCached);
}

export function validateIndexFormat(candidate, payload) {
  const regulation = normalize(candidate.regulation);
  if (!supportedRegulations.some((name) => normalize(name) === regulation))
    throw errorWithReason('invalid_payload', 'Invalid candidate regulation');
  if (payload.provider === 'victory-road') {
    const format = payload.format;
    if (format === undefined || format === null || format === '') return;
    if (typeof format !== 'string')
      throw errorWithReason('invalid_payload', 'VR format must be a string');
    if (championRegulation(format) !== regulation)
      throw errorWithReason('format_conflict', `Unexpected format: ${format}`);
    return;
  }
  const notes = payload.notes;
  if (notes === undefined || notes === null || candidate.regulationSettled)
    return;
  if (typeof notes !== 'string')
    throw errorWithReason('invalid_payload', 'Paste notes must be a string');
  for (const line of notes.split(/\r?\n/)) {
    const match = /^\s*Format\s*:\s*(.*?)\s*$/i.exec(line);
    if (match && championRegulation(match[1]) !== regulation)
      throw errorWithReason(
        'format_conflict',
        `Unexpected format: ${match[1]}`
      );
  }
}

export function resolvedPokemon(member) {
  const resolved = resolveBattleForm(member);
  return resolved.error ? member.pokemon : resolved.pokemon;
}

export function rosterMatches(members, expectedSpecies) {
  if (expectedSpecies === null || expectedSpecies === undefined) return true;
  if (
    !Array.isArray(expectedSpecies) ||
    expectedSpecies.length !== 6 ||
    !expectedSpecies.every(
      (species) => typeof species === 'string' && species.trim()
    )
  )
    throw errorWithReason('invalid_roster', 'Invalid published roster');
  const actual = members
    .map((member) => lookAlikeId(formId(resolvedPokemon(member))))
    .sort();
  const expected = expectedSpecies
    .map((species) => lookAlikeId(formId(species)))
    .sort();
  if (actual.some((species, index) => species !== expected[index]))
    throw errorWithReason(
      'roster_mismatch',
      'Paste species do not match the published roster'
    );
  return true;
}

export const catalogId = (regulation, pasteUrl, members) =>
  `${regulation.toLowerCase()}-${createHash('sha256')
    .update(
      JSON.stringify([
        regulation,
        pasteUrl,
        members.map(({ pokemon, item }) => [pokemon, item]).sort(),
      ])
    )
    .digest('hex')
    .slice(0, 16)}`;

function publishedForms(expectedSpecies) {
  const forms = new Map();
  for (const species of expectedSpecies ?? []) {
    const id = formId(species);
    const base = lookAlikeId(id);
    if (base !== id) forms.set(base, battleSpecies(species)?.name ?? species);
  }
  return forms;
}

export function teamFromIndex(candidate, payload, canonicalNames) {
  if (
    !candidate ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  )
    throw errorWithReason(
      'invalid_payload',
      'Invalid index candidate or paste payload'
    );
  validateIndexFormat(candidate, payload);
  if (typeof payload.paste !== 'string' || !payload.paste)
    throw errorWithReason('invalid_payload', 'Paste payload is missing sets');
  if (
    payload.notes !== undefined &&
    payload.notes !== null &&
    typeof payload.notes !== 'string'
  )
    throw errorWithReason('invalid_payload', 'Paste notes must be a string');
  let parsed;
  try {
    parsed = parsePaste(payload.paste);
  } catch (error) {
    throw errorWithReason('invalid_payload', error.message);
  }
  rosterMatches(parsed, candidate.expectedSpecies);
  const forms = publishedForms(candidate.expectedSpecies);
  const members = parsed.map((member) => {
    const resolved = resolvedPokemon(member);
    const pokemon = forms.get(formId(resolved)) ?? resolved;
    return {
      ...member,
      pokemon: canonicalNames.get(normalize(pokemon)) || pokemon,
    };
  });
  if (
    !Array.isArray(candidate.reports) ||
    candidate.reports.some(
      (report) =>
        !report ||
        typeof report.event !== 'string' ||
        typeof report.rank !== 'string' ||
        typeof report.sourceUrl !== 'string'
    )
  )
    throw errorWithReason('invalid_payload', 'Index reports are invalid');
  if (
    payload.publishedAt !== undefined &&
    typeof payload.publishedAt !== 'string'
  )
    throw errorWithReason('invalid_payload', 'Published date must be a string');
  candidate = {
    ...candidate,
    reports: reportsWithLadderNotes(
      candidate.reports,
      payload.notes,
      candidate.pasteUrl
    ),
  };
  return {
    id: catalogId(candidate.regulation, candidate.pasteUrl, members),
    sheetIds: [],
    name: candidate.name,
    creator: candidate.creator,
    regulation: candidate.regulation,
    ...(candidate.regulationInference
      ? { regulationInference: candidate.regulationInference }
      : {}),
    ...(candidate.format ? { format: candidate.format } : {}),
    publishedAt: payload.publishedAt || '',
    pasteUrl: candidate.pasteUrl,
    replicaCode: candidate.replicaCode || null,
    replicaStatus: '',
    reports: candidate.reports.map((report) => ({ ...report })),
    members,
    paste: payload.paste,
    pasteNotes: payload.notes || null,
  };
}

const pokemonKey = (name) => pokemonId(lookAlikeId(formId(name)));

export function enrich(team, data) {
  const sets = parsePaste(data.paste);
  const members = team.members.map((member) => {
    const memberKey = pokemonKey(member.pokemon);
    const matches = sets.filter(
      (set) =>
        pokemonKey(set.pokemon) === memberKey &&
        slug(set.item || '') === slug(member.item || '')
    );
    if (matches.length !== 1)
      throw new Error(`Cannot match ${member.pokemon} in ${team.pasteUrl}`);
    return { ...matches[0], pokemon: member.pokemon };
  });
  return {
    ...team,
    members,
    reports: reportsWithLadderNotes(
      team.reports ?? [],
      data.notes,
      team.pasteUrl
    ),
    paste: data.paste,
    pasteNotes: typeof data.notes === 'string' ? data.notes : null,
    pasteError: undefined,
  };
}

export async function enrichPastes(
  teams,
  { loadPaste, previousTeams = [], limit = teams.length, concurrency = 3 }
) {
  const previous = new Map(previousTeams.map((team) => [team.pasteUrl, team]));

  const baseReports = new Map(teams.map((team) => [team, team.reports ?? []]));
  const withBaseReports = (team) => ({
    ...team,
    reports: baseReports.get(team),
  });
  for (const team of teams) {
    const prior = previous.get(team.pasteUrl);
    if (!prior?.paste) continue;
    try {
      Object.assign(
        team,
        enrich(withBaseReports(team), {
          paste: prior.paste,
          notes: prior.pasteNotes,
        })
      );
    } catch {}
  }
  const selected = teams.slice(0, limit);
  let enriched = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < selected.length) {
      const team = selected[cursor++];
      try {
        Object.assign(
          team,
          enrich(withBaseReports(team), await loadPaste(team))
        );
        enriched++;
      } catch (error) {
        team.pasteError =
          error instanceof Error ? error.message : String(error);
        failed++;
      }
    }
  }
  await Promise.all(
    Array.from(
      { length: Math.min(Math.max(1, concurrency), selected.length) },
      worker
    )
  );
  return { attempted: selected.length, enriched, failed };
}

const listed = (value) => typeof value === 'string' && value.trim() !== '';
export const isLowDataTeam = (team) =>
  !team.members.every(
    (member) =>
      listed(member?.item) &&
      listed(member?.ability) &&
      Array.isArray(member?.moves) &&
      member.moves.filter(listed).length === 4
  );
export const hasRepeatedItem = (team) => {
  const items = team.members
    .map((member) => member?.item)
    .filter(listed)
    .map(normalize);
  return new Set(items).size !== items.length;
};

export function mergeSources(priorSources, frozenTeams, freshSources) {
  const frozenUrls = new Set(
    frozenTeams.flatMap((team) =>
      (Array.isArray(team?.reports) ? team.reports : []).map(
        (report) => report?.sourceUrl
      )
    )
  );
  const sheetHistory = frozenTeams.some((team) => team?.sheetIds?.length);
  const merged = new Map();
  const keyOf = ({ name, url }) => JSON.stringify([name, url]);
  for (const source of Array.isArray(priorSources) ? priorSources : [])
    if (
      typeof source?.name === 'string' &&
      typeof source.url === 'string' &&
      (frozenUrls.has(source.url) ||
        (sheetHistory && source.name === vgcPastesName))
    )
      merged.set(keyOf(source), source);
  for (const source of freshSources)
    merged.set(keyOf(source), { ...merged.get(keyOf(source)), ...source });
  return [...merged.values()];
}
