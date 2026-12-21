import { normalize, type Member, type Team } from './catalog.ts';
import type { BattleFormat } from './battle-format.ts';
import {
  copiesFor,
  copiesOf,
  inGameId,
  type CurrentSet,
  type TeamScope,
} from './current-sets.ts';
import {
  CHAMPIONS_STATS,
  natureEffect,
  parseChampionsSpread,
} from './paste.ts';
import { catalogSpreadSuggestions } from './spread-suggestions.ts';
import { catalogSuggestions, type CatalogSuggestion } from './workbench.ts';

export const vpSortLabel = (hasSets: boolean, active: boolean) =>
  hasSets || active ? 'VP spend' : 'VP spend (record an in-game set first)';

export const VP_COSTS = {
  move: 250,
  nature: 500,
  ability: 500,
  statPoint: 5,
  // ponytail: flat guess for a Pokémon with no recorded in-game set, and items are never priced; upgrade to a per-species estimate or owned-item tracking if the totals mislead.
  unrecorded: 1500,
} as const;

export interface SetVpCost {
  vp: number;
  recorded: boolean;
}

interface VpPart {
  label: string;
  vp: number;
}

interface MemberVpCost {
  pokemon: string;
  vp: number;
  parts: VpPart[];
  recorded: boolean;
}

interface TeamVpCost {
  total: number;
  members: MemberVpCost[];
}

interface VpCatalog {
  teams: Team[];
  allTeams?: Team[];
  currentRegulation: string;
}

function addedStatPoints(from: Member, to: Member): number {
  if (!from.spread?.trim() || !to.spread?.trim()) return 0;
  const before = parseChampionsSpread(from.spread);
  const after = parseChampionsSpread(to.spread);
  if (!before || !after) return 0;
  return CHAMPIONS_STATS.reduce(
    (sum, stat) => sum + Math.max(0, after[stat] - before[stat]),
    0
  );
}

const sumVp = (parts: readonly { vp: number }[]) =>
  parts.reduce((sum, part) => sum + part.vp, 0);

function setVpParts(from: Member, to: Member): VpPart[] {
  const parts: VpPart[] = [];

  const fromAbility = normalize(from.ability ?? '');
  const toAbility = normalize(to.ability ?? '');
  if (fromAbility && toAbility && fromAbility !== toAbility)
    parts.push({ label: 'Ability', vp: VP_COSTS.ability });

  const fromNature = normalize(from.nature ?? '');
  const toNature = normalize(to.nature ?? '');
  if (
    fromNature &&
    toNature &&
    fromNature !== toNature &&
    (natureEffect(from.nature) || natureEffect(to.nature))
  )
    parts.push({ label: 'Nature', vp: VP_COSTS.nature });

  const known = new Set(from.moves.map(normalize).filter(Boolean));
  const moves =
    known.size > 0
      ? to.moves.filter((move) => {
          const key = normalize(move);
          return key && !known.has(key);
        }).length
      : 0;
  if (moves)
    parts.push({
      label: moves === 1 ? '1 move' : `${moves} moves`,
      vp: VP_COSTS.move * moves,
    });

  const points = addedStatPoints(from, to);
  if (points)
    parts.push({
      label: points === 1 ? '1 stat point' : `${points} stat points`,
      vp: VP_COSTS.statPoint * points,
    });
  return parts;
}

export function setVpCost(from: Member | undefined, to: Member): SetVpCost {
  if (from === undefined) return { vp: VP_COSTS.unrecorded, recorded: false };
  return { vp: sumVp(setVpParts(from, to)), recorded: true };
}

const estimateCache = new WeakMap<Team[], Map<string, Member>>();

const listed = (value: string | null | undefined) => Boolean(value?.trim());
const incomplete = (member: Member) =>
  !listed(member.ability) ||
  !listed(member.nature) ||
  !listed(member.spread) ||
  member.moves.filter(listed).length < 4;
const seen = (values: CatalogSuggestion[]) =>
  values.filter(({ totalCount }) => totalCount > 0).map(({ value }) => value);

function filled(
  member: Member,
  teams: Team[],
  regulation: string,
  teammates: Member[]
): Member {
  let { ability, nature } = member;
  const moves = member.moves.filter(listed);
  if (!listed(ability) || !listed(nature) || moves.length < 4) {
    const options = catalogSuggestions(member, teams, regulation, teammates);
    if (!listed(ability)) ability = seen(options.abilities)[0] ?? null;
    if (!listed(nature)) nature = seen(options.natures)[0] ?? null;
    const known = new Set(moves.map(normalize));
    for (const move of seen(options.moves)) {
      if (moves.length >= 4) break;
      if (!known.has(normalize(move))) moves.push(move);
    }
  }
  const spread = listed(member.spread)
    ? member.spread
    : (catalogSpreadSuggestions(
        { ...member, nature },
        teams,
        regulation,
        1,
        teammates
      )[0]?.spread ?? null);
  return { ...member, ability, nature, moves, spread };
}

function estimatedMember(
  member: Member,
  members: readonly Member[],
  catalog: VpCatalog
): Member {
  if (!incomplete(member)) return member;
  let cache = estimateCache.get(catalog.teams);
  if (!cache) estimateCache.set(catalog.teams, (cache = new Map()));
  const key = `${members.indexOf(member)}:${JSON.stringify(members)}`;
  let estimate = cache.get(key);
  if (!estimate) {
    const teammates = members.filter((other) => other !== member);
    estimate = member;
    for (const teams of [catalog.teams, catalog.allTeams ?? []])
      if (incomplete(estimate))
        estimate = filled(
          estimate,
          teams,
          catalog.currentRegulation,
          teammates
        );
    cache.set(key, estimate);
  }
  return estimate;
}

export function closestCopy(
  sets: readonly CurrentSet[],
  to: Member,
  scope?: TeamScope
): CurrentSet | undefined {
  const copies = copiesFor(sets, to, scope);
  if (copies.length < 2) return copies[0];
  let best = copies[0];
  let bestVp = setVpCost(best.member, to).vp;
  for (const copy of copies.slice(1)) {
    const vp = setVpCost(copy.member, to).vp;
    if (vp < bestVp) {
      best = copy;
      bestVp = vp;
    }
  }
  return best;
}

export const copyVpCost = (
  sets: readonly CurrentSet[],
  to: Member,
  scope?: TeamScope
): SetVpCost => setVpCost(closestCopy(sets, to, scope)?.member, to);

export function teamVpCost(
  sets: readonly CurrentSet[],
  members: readonly Member[],
  catalog: VpCatalog,
  format: BattleFormat
): TeamVpCost {
  const costs = members.map((member): MemberVpCost => {
    const estimate =
      copiesOf(sets, member).length > 0
        ? estimatedMember(member, members, catalog)
        : member;
    const to =
      inGameId(estimate) === inGameId(member)
        ? estimate
        : { ...estimate, ability: member.ability };
    const copy = closestCopy(sets, to, { members, format });
    if (!copy)
      return {
        pokemon: member.pokemon,
        vp: VP_COSTS.unrecorded,
        parts: [],
        recorded: false,
      };
    const parts = setVpParts(copy.member, to);
    return {
      pokemon: member.pokemon,
      vp: sumVp(parts),
      parts,
      recorded: true,
    };
  });
  return { total: sumVp(costs), members: costs };
}

export function sortByVpCost<T extends { members: readonly Member[] }>(
  teams: readonly T[],
  sets: readonly CurrentSet[] | null,
  catalog: VpCatalog,
  formatOf: (team: T) => BattleFormat
): T[] {
  if (!sets) return [...teams];
  return teams
    .map((team) => ({
      team,
      total: teamVpCost(sets, team.members, catalog, formatOf(team)).total,
    }))
    .sort((a, b) => a.total - b.total)
    .map(({ team }) => team);
}

export const formatVp = (vp: number) => `${vp.toLocaleString('en-US')} VP`;
