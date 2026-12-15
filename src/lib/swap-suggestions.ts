import { resolveBattleForm } from './battle-forms.ts';
import { knownName } from './canonical-names.ts';
import {
  MAX_TEAM_MEGAS,
  compareTeams,
  megaStoneTargets,
  normalize,
  voteWeights,
  type Member,
  type Team,
} from './catalog.ts';
import { isCompleteSpread, parseChampionsSpread } from './paste.ts';
import { canonicalMember } from './member-validation.ts';
import { ladderScore, type LadderShares } from './ladder.ts';
import { formId, isMegaSpecies, pokemonId } from './pokemon-names.ts';
import {
  isRosterLegal,
  rosterSpecies,
  withRegulationFallback,
} from './rosters.ts';
import { weightedSets } from './set-stats.ts';

export interface FavoriteTeamSource {
  id: string;
  name: string;
  members: Member[];
  original?: Pick<Team, 'regulation'>;
}

const sourceStub = (
  id: string,
  name: string,
  regulation: string,
  members: Member[]
): Team => ({
  id,
  name,
  regulation,
  members,
  pasteUrl: '',
  paste: null,
  sheetIds: [],
  creator: '',
  publishedAt: '',
  replicaCode: null,
  replicaStatus: '',
  reports: [],
  pasteNotes: null,
});

export const CLOSE_SHARED = 3;
export const fitKey = (shared: number, ladder: number) =>
  shared >= CLOSE_SHARED ? shared : ladder;
export const SLOT_SUGGESTION_LIMIT = 30;

export interface PokemonSuggestion {
  pokemon: string;
  member: Member;
  sharedTeammates: number;
  matchingDetails: number;
  support: number;
  closeSupport: number;
  ladder: number;
  source: Team;
  favorite?: true;
  favoriteTeamName?: string;
}

export interface SwapSuggestion extends PokemonSuggestion {
  slot: number;
}

export function onePerPokemon<T extends PokemonSuggestion>(
  rows: readonly T[]
): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = normalize(resolveBattleForm(row.member).pokemon);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const matchingDetails = (a: Member, b: Member) =>
  (['item', 'ability', 'nature', 'spread'] as const).filter(
    (field) =>
      a[field] && b[field] && normalize(a[field]) === normalize(b[field])
  ).length +
  a.moves.filter((move) =>
    b.moves.some((other) => normalize(move) === normalize(other))
  ).length;

export interface SourceTeamFit {
  shared: number;
  details: number;
}

export function sourceTeamFit(team: Team, teammates: Member[]): SourceTeamFit {
  let shared = 0;
  let details = 0;
  for (const member of teammates) {
    const id = pokemonId(member.pokemon);
    const match = team.members.find(
      (candidate) => pokemonId(candidate.pokemon) === id
    );
    if (!match) continue;
    shared++;
    details += matchingDetails(member, match);
  }
  return { shared, details };
}

export function rankFavoriteTeams<
  T extends Pick<FavoriteTeamSource, 'members'>,
>(
  favorites: readonly T[],
  teammates: Member[]
): { team: T; shared: number; details: number }[] {
  return favorites
    .map((team) => ({
      team,
      ...sourceTeamFit({ members: team.members } as Team, teammates),
    }))
    .sort((a, b) => b.shared - a.shared || b.details - a.details);
}

function rankedSourceTeams(
  teammates: Member[],
  teams: Team[],
  currentRegulation: string
) {
  return teams
    .map((team) => ({
      team,
      regulation: team.regulation,
      ...sourceTeamFit(team, teammates),
    }))
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        b.details - a.details ||
        compareTeams(a.team, b.team, currentRegulation)
    );
}

interface Candidate {
  form: string;
  names: Map<string, number>;
  entries: { member: Member; weight: number; regulation: string }[];
  teamIds: Set<string>;
  support: number;
  closeSupport: number;
  ladder: number;
  bestShared: number;
  bestDetails: number;
  bestSource: Team;
}

const empty = (value: string | null) => !normalize(value ?? '');
const clean = (value: string | null) => (empty(value) ? null : value);

const known = (kind: 'item' | 'ability' | 'move', value: string | null) =>
  empty(value) || Boolean(knownName(kind, value ?? ''));

export function isKnownMember(member: Member): boolean {
  if (resolveBattleForm(member).error !== null) return false;
  return (
    known('item', member.item) &&
    known('ability', member.ability) &&
    member.moves.every((move) => known('move', move))
  );
}

function mostCommon<T>(
  values: readonly T[],
  key: (value: T) => string,
  weight: (value: T) => number
) {
  const counts = new Map<string, { value: T; count: number }>();
  for (const value of values) {
    const entry = counts.get(key(value));
    if (entry) entry.count += weight(value);
    else counts.set(key(value), { value, count: weight(value) });
  }
  let best: { value: T; count: number } | null = null;
  for (const entry of counts.values())
    if (!best || entry.count > best.count) best = entry;
  return best?.value ?? null;
}

function topMoves(
  members: readonly Member[],
  weight: (member: Member) => number
) {
  const counts = new Map<string, { value: string; count: number }>();
  for (const member of members)
    for (const move of member.moves) {
      if (empty(move)) continue;
      const entry = counts.get(normalize(move));
      if (entry) entry.count += weight(member);
      else counts.set(normalize(move), { value: move, count: weight(member) });
    }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map(({ value }) => value);
}

const signatureOf = (member: Member) =>
  [
    normalize(member.item ?? ''),
    normalize(member.ability ?? ''),
    normalize(member.nature ?? ''),
    normalize(member.spread ?? ''),
    member.moves.map(normalize).sort().join('|'),
  ].join('||');

function mostCommonName(names: Map<string, number>, fallback: string) {
  let display = fallback;
  let best = 0;
  for (const [name, count] of names)
    if (count > best) [display, best] = [name, count];
  return display;
}

function usualMember(
  form: string,
  names: Map<string, number>,
  picked: readonly { member: Member; weight: number }[],
  teammates: Member[]
): Member | null {
  const weights = new Map<Member, number>();
  const canonical = picked.map(({ member: entry, weight }) => {
    const member = canonicalMember(entry);
    weights.set(member, weight);
    return member;
  });
  const weightOf = (member: Member) => weights.get(member) ?? 0;
  const totalWeight = (members: Member[]) =>
    members.reduce((sum, member) => sum + weightOf(member), 0);
  const teammateItems = new Set(
    teammates.map((member) => normalize(member.item ?? '')).filter(Boolean)
  );
  const representative = canonical[0];
  const signature =
    mostCommon(canonical, signatureOf, weightOf) ?? representative;
  const matching = canonical.filter(
    (member) => signatureOf(member) === signatureOf(signature)
  );
  const topCount = matching.length;
  const consensus =
    topCount >= 2 &&
    totalWeight(matching) * 2 >= totalWeight(canonical) &&
    !teammateItems.has(normalize(signature.item ?? ''));

  let item: string | null;
  let ability: string | null;
  let nature: string | null;
  let spread: string | null;
  let moves: string[];

  if (consensus) {
    ({ item, ability, nature, spread, moves } = signature);
  } else {
    const stone = isMegaSpecies(form);
    const items = canonical.filter(
      (member) =>
        !empty(member.item) &&
        !teammateItems.has(normalize(member.item ?? '')) &&
        (!stone ||
          Object.values(megaStoneTargets(member.item ?? '') ?? {})
            .map(normalize)
            .includes(normalize(form)))
    );
    const chosen = mostCommon(
      items,
      (member) => normalize(member.item ?? ''),
      weightOf
    );
    if (!chosen) return null;
    item = chosen.item;

    const itemKey = normalize(item ?? '');
    const withItem = canonical.filter(
      (member) => normalize(member.item ?? '') === itemKey
    );
    ability =
      mostCommon(
        withItem.filter((member) => !empty(member.ability)),
        (member) => normalize(member.ability ?? ''),
        weightOf
      )?.ability ??
      mostCommon(
        canonical.filter((member) => !empty(member.ability)),
        (member) => normalize(member.ability ?? ''),
        weightOf
      )?.ability ??
      null;

    const pair = (member: Member) =>
      `${normalize(member.nature ?? '')}|${normalize(member.spread ?? '')}`;
    const pickPair = (pool: Member[]) => {
      const pairs = pool.filter(
        (member) => !empty(member.nature) || !empty(member.spread)
      );
      const complete = pairs.filter((member) =>
        isCompleteSpread(parseChampionsSpread(member.spread))
      );
      return mostCommon(complete.length ? complete : pairs, pair, weightOf);
    };
    const withAbility = withItem.filter(
      (member) => normalize(member.ability ?? '') === normalize(ability ?? '')
    );
    const exact =
      pickPair(withAbility) ?? pickPair(withItem) ?? pickPair(canonical);
    nature = exact?.nature ?? null;
    spread = exact?.spread ?? null;

    const pairKey = nature
      ? `${normalize(nature)}|${normalize(spread ?? '')}`
      : '';
    const narrowest = withAbility.filter(
      (member) => !pairKey || pair(member) === pairKey
    );
    moves = topMoves(narrowest, weightOf);
    if (moves.length < 4) moves = topMoves(withAbility, weightOf);
    if (moves.length < 4) moves = topMoves(canonical, weightOf);
  }

  const member: Member = {
    pokemon: mostCommonName(names, form),
    item: clean(item),
    ability: clean(ability),
    nature: clean(nature),
    spread: clean(spread),
    moves,
  };
  if (resolveBattleForm(member).error !== null) return null;
  if (
    !known('item', member.item) ||
    !known('ability', member.ability) ||
    !member.moves.every((move) => known('move', move))
  )
    return null;
  return member;
}

function synthesize(
  candidate: Candidate,
  teammates: Member[],
  currentRegulation: string
): PokemonSuggestion | null {
  const picked = withRegulationFallback(
    candidate.entries.filter(({ member }) => isKnownMember(member)),
    currentRegulation
  ).map(({ entry, weight }) => ({
    member: entry.member,
    weight: entry.weight * weight,
  }));
  const member =
    picked.length &&
    usualMember(candidate.form, candidate.names, picked, teammates);
  if (!member) return null;
  return {
    pokemon: member.pokemon,
    member,
    sharedTeammates: candidate.bestShared,
    matchingDetails: candidate.bestDetails,
    support: candidate.support,
    closeSupport: candidate.closeSupport,
    ladder: candidate.ladder,
    source: candidate.bestSource,
  };
}

function buildFavoriteSuggestions(
  teammates: Member[],
  favoriteTeams: readonly FavoriteTeamSource[],
  excluded: ReadonlySet<string>,
  megas: number,
  queryKey: string,
  minShared: number,
  currentRegulation: string
): PokemonSuggestion[] {
  if (!favoriteTeams.length) return [];
  const teammateItems = new Set(
    teammates.map((member) => normalize(member.item ?? '')).filter(Boolean)
  );
  const seen = new Set<string>();
  const rows: PokemonSuggestion[] = [];
  for (const { team: favTeam, shared, details } of rankFavoriteTeams(
    favoriteTeams,
    teammates
  )) {
    if (shared < minShared) continue;
    for (const raw of favTeam.members) {
      const resolved = resolveBattleForm(raw);
      if (resolved.error || !isKnownMember(raw)) continue;
      const { pokemon: form } = resolved;
      if (excluded.has(pokemonId(form))) continue;
      if (isMegaSpecies(form) && megas >= MAX_TEAM_MEGAS) continue;
      if (
        queryKey &&
        !normalize(form).includes(queryKey) &&
        !pokemonId(form).includes(queryKey)
      )
        continue;
      const canonical = canonicalMember(raw);
      if (
        !empty(canonical.item) &&
        teammateItems.has(normalize(canonical.item ?? ''))
      )
        continue;
      const member: Member = {
        pokemon: canonical.pokemon,
        item: clean(canonical.item),
        ability: clean(canonical.ability),
        nature: clean(canonical.nature),
        spread: clean(canonical.spread),
        moves: canonical.moves.filter((move) => !empty(move)),
      };
      const key = `${normalize(form)}|${signatureOf(member)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        pokemon: member.pokemon,
        member,
        sharedTeammates: shared,
        matchingDetails: details,
        support: 1,
        closeSupport: shared >= CLOSE_SHARED ? 1 : 0,
        ladder: 0,
        source: sourceStub(
          favTeam.id,
          favTeam.name,
          favTeam.original?.regulation ?? currentRegulation,
          favTeam.members
        ),
        favorite: true,
        favoriteTeamName: favTeam.name,
      });
    }
  }
  return rows;
}

export function pokemonSuggestions(
  teammates: Member[],
  teams: Team[],
  currentRegulation: string,
  excludePokemon?: string,
  query = '',
  {
    minShared = 1,
    limit = 6,
    ladder,
  }: { minShared?: number; limit?: number; ladder?: LadderShares } = {},
  favoriteTeams: readonly FavoriteTeamSource[] = []
): PokemonSuggestion[] {
  const evidenceTeams = teams.filter((team) => team.regulation !== 'Unknown');
  const weight = voteWeights(evidenceTeams, currentRegulation);
  const ranked = rankedSourceTeams(teammates, evidenceTeams, currentRegulation);
  const excluded = new Set<string>();
  teammates.forEach((member) => excluded.add(pokemonId(member.pokemon)));
  if (excludePokemon) excluded.add(pokemonId(excludePokemon));
  const megas = teammates.filter((member) =>
    isMegaSpecies(resolveBattleForm(member).pokemon || member.pokemon)
  ).length;
  const mates = teammates.map((member) => resolveBattleForm(member).pokemon);
  const queryKey = normalize(query);
  const favoriteRows = buildFavoriteSuggestions(
    teammates,
    favoriteTeams,
    excluded,
    megas,
    queryKey,
    queryKey ? 0 : minShared,
    currentRegulation
  );
  for (const row of favoriteRows)
    row.ladder = ladderScore(
      ladder,
      resolveBattleForm(row.member).pokemon,
      mates
    );
  const favoriteKeys = new Set(
    favoriteRows.map(
      (row) =>
        `${normalize(resolveBattleForm(row.member).pokemon)}|${signatureOf(row.member)}`
    )
  );
  const candidates = new Map<string, Candidate>();
  const effectiveMinShared = queryKey ? 0 : minShared;
  const fitWeights = new Map<(typeof ranked)[number], number>();
  if (effectiveMinShared > 0)
    for (const close of [true, false])
      for (const { entry, weight: scale } of withRegulationFallback(
        ranked.filter(
          (row) =>
            row.shared >= effectiveMinShared &&
            row.shared >= CLOSE_SHARED === close
        ),
        currentRegulation
      ))
        fitWeights.set(entry, scale);
  for (const row of ranked) {
    const { team, shared, details } = row;
    const fits = shared >= effectiveMinShared;
    if (!fits && !ladder) break;
    const scale = fits && effectiveMinShared > 0 ? fitWeights.get(row) : 1;
    if (scale === undefined) continue;
    const voteWeight = weight(team);
    const earlier = team.regulation !== currentRegulation;
    for (const member of team.members) {
      const resolved = resolveBattleForm(member);
      if (resolved.error) continue;
      const { pokemon: form } = resolved;
      if (excluded.has(pokemonId(form))) continue;
      if (earlier && !isRosterLegal(form, currentRegulation)) continue;
      if (isMegaSpecies(form) && megas >= MAX_TEAM_MEGAS) continue;
      if (
        queryKey &&
        !normalize(form).includes(queryKey) &&
        !pokemonId(form).includes(queryKey)
      )
        continue;
      let candidate = candidates.get(form);
      if (!fits && candidate && candidate.bestShared >= effectiveMinShared)
        continue;
      if (!candidate) {
        const fit = ladderScore(ladder, form, mates);
        if (!fits && !fit) continue;
        candidate = {
          form,
          names: new Map(),
          entries: [],
          teamIds: new Set(),
          support: 0,
          closeSupport: 0,
          ladder: fit,
          bestShared: shared,
          bestDetails: details,
          bestSource: team,
        };
        candidates.set(form, candidate);
      }
      candidate.names.set(
        member.pokemon,
        (candidate.names.get(member.pokemon) ?? 0) + 1
      );
      candidate.entries.push({
        member,
        weight: voteWeight,
        regulation: team.regulation,
      });
      if (!candidate.teamIds.has(team.id)) {
        candidate.teamIds.add(team.id);
        candidate.support += voteWeight * scale;
        if (shared >= CLOSE_SHARED)
          candidate.closeSupport += voteWeight * scale;
      }
    }
  }
  const catalogRows: PokemonSuggestion[] = [];
  const ordered = [...candidates.values()].sort(
    (a, b) =>
      fitKey(b.bestShared, b.ladder) - fitKey(a.bestShared, a.ladder) ||
      b.bestShared - a.bestShared ||
      b.support - a.support ||
      b.bestDetails - a.bestDetails ||
      compareTeams(a.bestSource, b.bestSource, currentRegulation) ||
      a.form.localeCompare(b.form)
  );
  for (const candidate of ordered) {
    if (catalogRows.length >= limit) break;
    const suggestion = synthesize(candidate, teammates, currentRegulation);
    if (!suggestion) continue;
    const key = `${normalize(resolveBattleForm(suggestion.member).pokemon)}|${signatureOf(suggestion.member)}`;
    if (!favoriteKeys.has(key)) catalogRows.push(suggestion);
  }
  const present = new Set(
    [...favoriteRows, ...catalogRows].map((row) =>
      normalize(resolveBattleForm(row.member).pokemon)
    )
  );
  const rosterRows: PokemonSuggestion[] = queryKey
    ? rosterSpecies(currentRegulation)
        .filter((name) => {
          const key = normalize(name);
          return (
            key.includes(queryKey) &&
            !present.has(key) &&
            !excluded.has(pokemonId(name))
          );
        })
        .map((name) => ({
          pokemon: name,
          member: {
            pokemon: name,
            item: null,
            ability: null,
            nature: null,
            spread: null,
            moves: [],
          },
          sharedTeammates: 0,
          matchingDetails: 0,
          support: 0,
          closeSupport: 0,
          ladder: 0,
          source: sourceStub('', '', currentRegulation, []),
        }))
    : [];
  const sourced = [...favoriteRows, ...catalogRows];
  if (!queryKey)
    sourced.sort(
      (a, b) =>
        fitKey(b.sharedTeammates, b.ladder) -
          fitKey(a.sharedTeammates, a.ladder) ||
        b.sharedTeammates - a.sharedTeammates ||
        b.support - a.support ||
        b.matchingDetails - a.matchingDetails ||
        Number(Boolean(b.favorite)) - Number(Boolean(a.favorite))
    );
  return [...sourced, ...rosterRows];
}

export function commonSet(
  pokemon: string,
  teams: Team[],
  currentRegulation: string
): Member | null {
  const legal = (member: Member, team: Team) => {
    const form = resolveBattleForm(member);
    return (
      !form.error &&
      (team.regulation === currentRegulation ||
        isRosterLegal(form.pokemon, currentRegulation))
    );
  };
  const forms = new Map<
    string,
    { support: number; names: Map<string, number> }
  >();
  for (const { member, weight } of weightedSets(
    pokemon,
    teams,
    currentRegulation,
    legal
  )) {
    const form = resolveBattleForm(member).pokemon;
    const entry = forms.get(form) ?? { support: 0, names: new Map() };
    entry.support += weight;
    entry.names.set(member.pokemon, (entry.names.get(member.pokemon) ?? 0) + 1);
    forms.set(form, entry);
  }
  for (const [form, { names }] of [...forms].sort(
    ([a, x], [b, y]) => y.support - x.support || a.localeCompare(b)
  )) {
    const member = usualMember(
      form,
      names,
      weightedSets(
        pokemon,
        teams,
        currentRegulation,
        (member, team) =>
          legal(member, team) &&
          resolveBattleForm(member).pokemon === form &&
          isKnownMember(member)
      ),
      []
    );
    if (member?.moves.length) return member;
  }
  return null;
}

export function swapSuggestions(
  members: Member[],
  teams: Team[],
  currentRegulation: string,
  pokemon: string,
  favoriteTeams: readonly FavoriteTeamSource[] = []
): SwapSuggestion[] {
  const wanted = formId(pokemon);
  const candidates: SwapSuggestion[] = [];
  for (const [slot, replaced] of members.entries()) {
    const teammates = members.filter((_, index) => index !== slot);
    for (const suggestion of pokemonSuggestions(
      teammates,
      teams,
      currentRegulation,
      replaced.pokemon,
      pokemon,
      { minShared: 1, limit: 6 },
      favoriteTeams
    ))
      if (normalize(resolveBattleForm(suggestion.member).pokemon) === wanted)
        candidates.push({ ...suggestion, slot });
  }
  return candidates.sort((a, b) => {
    const favDiff = Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
    if (favDiff) return favDiff;
    if (a.favorite && b.favorite) {
      return (
        b.sharedTeammates - a.sharedTeammates ||
        b.matchingDetails - a.matchingDetails ||
        a.slot - b.slot
      );
    }
    return (
      b.sharedTeammates - a.sharedTeammates ||
      b.support - a.support ||
      b.matchingDetails - a.matchingDetails ||
      compareTeams(a.source, b.source, currentRegulation) ||
      a.slot - b.slot
    );
  });
}
