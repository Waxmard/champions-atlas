import { readFileSync } from 'node:fs';
import { isExcludedCatalogEvent, normalize } from '../src/lib/catalog.ts';
import { isMegaSpecies } from '../src/lib/pokemon-names.ts';
import { rosterRegulations } from '../src/lib/rosters.ts';
import {
  battleSpecies,
  championsItem,
  resolveBattleForm,
} from '../src/lib/battle-forms.ts';

const sourceStems = rosterRegulations.map((regulation) =>
  regulation.toLowerCase()
);
export const supportedRegulations = Object.freeze(
  sourceStems.map((stem) => stem.toUpperCase())
);
const open = ['M-C'];
export const openRegulations = Object.freeze(
  process.env.OPEN_REGULATIONS === undefined
    ? open
    : process.env.OPEN_REGULATIONS.split(',').filter(Boolean)
);
const loadedSnapshots = sourceStems.map((stem) => {
  const sourceText = readFileSync(
    new URL(`./data/champions-${stem}.json`, import.meta.url),
    'utf8'
  );
  return { sourceText, snapshot: JSON.parse(sourceText) };
});

export const eligibilitySourceTexts = Object.freeze(
  loadedSnapshots.map(({ sourceText }) => sourceText)
);

const snapshots = new Map();
const rowIdsByRegulation = new Map();

function validateSnapshot({ sourceText, snapshot }) {
  const {
    regulation,
    rulesUrl,
    rosterUrl,
    pokemon,
    megas,
    addedItems = [],
  } = snapshot ?? {};
  if (
    !supportedRegulations.includes(regulation) ||
    snapshots.has(regulation) ||
    typeof rulesUrl !== 'string' ||
    typeof rosterUrl !== 'string' ||
    !pokemon ||
    Array.isArray(pokemon) ||
    typeof pokemon !== 'object' ||
    !Object.keys(pokemon).length ||
    !megas ||
    Array.isArray(megas) ||
    typeof megas !== 'object' ||
    !Object.keys(megas).length ||
    typeof sourceText !== 'string'
  )
    throw new Error(`Invalid Champions eligibility snapshot: ${regulation}`);
  if (!Array.isArray(addedItems))
    throw new Error(`Invalid ${regulation} added item: ${addedItems}`);
  for (const key of addedItems)
    if (
      typeof key !== 'string' ||
      key !== normalize(key) ||
      !championsItem(key)
    )
      throw new Error(`Invalid ${regulation} added item: ${key}`);

  const rowIdsByKey = new Map();
  for (const [officialId, keys] of Object.entries(pokemon)) {
    if (
      !/^\d{4}-\d{3}$/.test(officialId) ||
      !Array.isArray(keys) ||
      !keys.length
    )
      throw new Error(`Invalid ${regulation} Pokémon row: ${officialId}`);
    const uniqueKeys = new Set();
    for (const key of keys) {
      if (
        typeof key !== 'string' ||
        !key ||
        key !== normalize(key) ||
        uniqueKeys.has(key) ||
        !battleSpecies(key)
      )
        throw new Error(`Invalid ${regulation} Pokémon key: ${key}`);
      uniqueKeys.add(key);
      const ids = rowIdsByKey.get(key) ?? new Set();
      ids.add(officialId);
      rowIdsByKey.set(key, ids);
    }
  }

  for (const [key, officialId] of Object.entries(megas)) {
    const species = battleSpecies(key);
    if (
      !key ||
      key !== normalize(key) ||
      !species ||
      !isMegaSpecies(species.name) ||
      !Object.hasOwn(pokemon, officialId)
    )
      throw new Error(
        `Invalid ${regulation} Mega key or roster reference: ${key}`
      );
  }
  rowIdsByRegulation.set(regulation, rowIdsByKey);
  snapshots.set(regulation, snapshot);
}

for (const loadedSnapshot of loadedSnapshots) validateSnapshot(loadedSnapshot);
export const eligiblePokemonKeys = Object.freeze([
  ...new Set(
    loadedSnapshots.flatMap(({ snapshot }) => [
      ...Object.values(snapshot.pokemon).flat(),
      ...Object.keys(snapshot.megas),
    ])
  ),
]);
if (snapshots.size !== sourceStems.length)
  throw new Error('Champions eligibility snapshots are incomplete.');

const itemAllowed = (item, regulation) =>
  !supportedRegulations
    .slice(supportedRegulations.indexOf(regulation) + 1)
    .some((later) =>
      snapshots.get(later).addedItems?.includes(normalize(item))
    );

function errorForSnapshot(team, snapshot) {
  const { regulation, pokemon, megas } = snapshot;
  const rowIdsByKey = rowIdsByRegulation.get(regulation);

  for (const [index, member] of team.members.entries()) {
    if (!member || typeof member !== 'object' || Array.isArray(member))
      return `Regulation ${regulation}: Pokémon form at slot ${index + 1} is malformed.`;
    const name = member.pokemon;
    if (typeof name !== 'string' || !name.trim())
      return `Regulation ${regulation}: Pokémon form at slot ${index + 1} is missing.`;
    if (
      (member.item != null && typeof member.item !== 'string') ||
      (member.ability != null && typeof member.ability !== 'string')
    )
      return `Regulation ${regulation}: ${name} has malformed battle-form data.`;

    const species = battleSpecies(name);
    if (!species)
      return `Regulation ${regulation}: ${name} is not an eligible Pokémon/form.`;
    const resolved = resolveBattleForm(member);
    if (resolved.error)
      return `Regulation ${regulation}: ${name} has unresolved form ${resolved.pokemon} (${resolved.error}).`;

    if (isMegaSpecies(species.name)) {
      const megaKey = normalize(species.name);
      const officialId = megas[megaKey];
      if (
        !officialId ||
        !Object.hasOwn(pokemon, officialId) ||
        normalize(resolved.pokemon) !== megaKey
      )
        return `Regulation ${regulation}: Mega form ${species.name} is not permitted.`;
      continue;
    }

    const officialIds = rowIdsByKey.get(normalize(name));
    if (!officialIds)
      return `Regulation ${regulation}: ${name} is not an eligible Pokémon/form.`;
    if (isMegaSpecies(resolved.pokemon)) {
      const megaKey = normalize(resolved.pokemon);
      if (!officialIds.has(megas[megaKey]))
        return `Regulation ${regulation}: Mega form ${resolved.pokemon} is not permitted for ${name}.`;
    }
  }
  for (const { item } of team.members)
    if (item && !itemAllowed(item, regulation))
      return `Regulation ${regulation}: ${item} is not a permitted held item.`;
  return null;
}

export function teamEligibilityError(team) {
  if (!team || typeof team !== 'object' || Array.isArray(team))
    return 'Regulation missing: team is malformed.';
  if (isExcludedCatalogEvent(team)) return 'Excluded catalog event.';
  if (typeof team.regulation !== 'string' || !team.regulation.trim())
    return 'Regulation missing: regulation is missing or malformed.';
  const regulation = team.regulation;
  if (!Array.isArray(team.members) || team.members.length !== 6)
    return `Regulation ${regulation}: expected exactly six Pokémon.`;

  if (regulation === 'Unknown') {
    for (const snapshot of snapshots.values())
      if (!errorForSnapshot(team, snapshot)) return null;
    const first = errorForSnapshot(team, snapshots.get('M-A'));
    return `Regulation Unknown: no single supported roster admits the whole team; ${first.replace(/^Regulation M-A: /, '')}`;
  }

  const snapshot = snapshots.get(regulation);
  if (!snapshot) {
    const firstName = team.members.find(
      (member) => typeof member?.pokemon === 'string'
    )?.pokemon;
    return `Regulation ${regulation}: unsupported regulation${firstName ? ` for ${firstName}` : ''}.`;
  }
  return errorForSnapshot(team, snapshot);
}

export function settleRegulation(source, team) {
  if (!snapshots.has(team?.regulation) || !teamEligibilityError(team)) return;
  const from = supportedRegulations.indexOf(team.regulation);
  const distance = (name) =>
    Math.abs(supportedRegulations.indexOf(name) - from);
  const [regulation] = supportedRegulations
    .filter((name) => !teamEligibilityError({ ...team, regulation: name }))
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        supportedRegulations.indexOf(b) - supportedRegulations.indexOf(a)
    );
  if (!regulation) return;
  console.warn(
    `${source}: moved ${team.name || team.id || 'unnamed team'} from Regulation ${team.regulation} to ${regulation}`
  );
  team.regulation = regulation;
  delete team.regulationInference;
}

const isExcludedEvent = (team) =>
  Boolean(team && typeof team === 'object' && !Array.isArray(team)) &&
  isExcludedCatalogEvent(team);

export function rejectIneligibleTeam(source, team, noteReason) {
  settleRegulation(source, team);
  const error = teamEligibilityError(team);
  if (!error) return false;
  noteReason(isExcludedEvent(team) ? 'excluded_event' : 'ineligible_species');
  console.warn(
    `${source}: skipped ${team?.name || team?.id || 'unnamed team'} (${error})`
  );
  return true;
}

export function admitSourceTeams(
  name,
  parsed,
  { fullHistory, activeRegulations, frozenIds, noteReason, sourceStats }
) {
  for (const team of parsed.teams) settleRegulation(name, team);
  for (const team of parsed.teams)
    if (!fullHistory && !activeRegulations.has(team.regulation))
      noteReason('outside_current_regulation');
  const accepted = parsed.teams.filter((team) => {
    if (!fullHistory && !activeRegulations.has(team.regulation)) return false;
    if (!fullHistory && frozenIds.has(team.id)) {
      noteReason('frozen_history_conflict');
      console.warn(`${name}: skipped ID ${team.id} (frozen history conflict)`);
      return false;
    }
    return !rejectIneligibleTeam(name, team, noteReason);
  });
  for (const entry of parsed.skipped)
    noteReason(entry.reason || 'invalid_record');
  const discovered = parsed.teams.length + parsed.skipped.length;
  sourceStats.push({
    name,
    counts: {
      discovered,
      accepted: accepted.length,
      priorRetained: 0,
      skipped: discovered - accepted.length,
      merged: 0,
    },
  });
  return accepted;
}
