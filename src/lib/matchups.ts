import type { BattleFormat } from './battle-format.ts';
import {
  autoField,
  battleSpeed,
  fieldSetBy,
  hits,
  intimidates,
  strongest,
  type BattleField,
  type BattleTerrain,
  type BattleWeather,
  type Hit,
  type HitConditions,
} from './battle-calc.ts';
import { resolveBattleForm } from './battle-forms.ts';
import { canonicalName, knownName } from './canonical-names.ts';
import { normalize, type Member, type Team } from './catalog.ts';
import type { LadderData, UsageBuild } from './ladder.ts';
import { canonicalMember } from './member-validation.ts';
import {
  baseForm,
  browsePokemon,
  isMegaSpecies,
  pokemonId,
} from './pokemon-names.ts';
import { fallsBackTo, rosterSpecies } from './rosters.ts';
import { legalIn, speciesNames, weightedSets } from './set-stats.ts';
import {
  catalogSpreadSuggestions,
  likelyNature,
  standardSpreadSuggestion,
} from './spread-suggestions.ts';
import { commonSet, isKnownMember } from './swap-suggestions.ts';

const THREATS = 20;
const ITEMS = 6;

const threatCache = new WeakMap<
  Team[],
  { regulation: string; sets: Member[] }
>();

const usableLadder = (regulation: string, ladder?: LadderData) =>
  ladder && fallsBackTo(regulation, ladder.regulation) ? ladder : undefined;

export function opposingNames(
  teams: Team[],
  regulation: string,
  ladder?: LadderData
): string[] {
  const legal = legalIn(regulation);
  const recorded = speciesNames(teams, regulation)
    .map((name) => ({
      name,
      share: weightedSets(name, teams, regulation, legal).reduce(
        (sum, set) => sum + set.weight,
        0
      ),
    }))
    .filter(({ share }) => share > 0)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name))
    .map(({ name }) => name);
  const usage = usableLadder(regulation, ladder)?.usage;
  if (!usage) return recorded;
  const listed = new Set(recorded.map(pokemonId));
  const roster = new Map(
    rosterSpecies(regulation)
      .map(browsePokemon)
      .map((name) => [pokemonId(name), name])
  );
  return [
    ...recorded,
    ...Object.entries(usage).flatMap(([id, row]) =>
      row && Object.keys(row.moves).length && !listed.has(id)
        ? (roster.get(id) ?? [])
        : []
    ),
  ];
}

const buildMember = (
  pokemon: string,
  build: Pick<Member, 'item' | 'ability' | 'moves'>
): Member | null => {
  const member = {
    pokemon,
    item: build.item,
    ability: build.ability,
    moves: build.moves,
    nature: null,
    spread: null,
  };
  return isKnownMember(member) ? canonicalMember(member) : null;
};

interface OpposingBuild extends Pick<Member, 'item' | 'ability' | 'moves'> {
  evidence: string;
}

export const setKey = (
  member: Pick<Member, 'pokemon' | 'item' | 'ability' | 'moves'>
): string =>
  [
    member.item ?? '',
    resolveBattleForm(member).ability ?? '',
    ...[...member.moves].sort(),
  ]
    .map(normalize)
    .join();

export function opposingBuilds(
  name: string,
  teams: Team[],
  regulation: string,
  item: string,
  builds: readonly UsageBuild[]
): OpposingBuild[] {
  const held = normalize(item);
  const usage = builds.filter((build) => normalize(build.item) === held);
  const listed = new Set(
    usage.map((build) => setKey({ ...build, pokemon: name }))
  );
  const groups = new Map<
    string,
    { member: Member; weight: number; count: number }
  >();
  for (const { member: recorded, weight } of weightedSets(
    name,
    teams,
    regulation,
    legalIn(regulation)
  )) {
    if (
      weight <= 0 ||
      !recorded.moves.length ||
      normalize(canonicalName('item', recorded.item ?? '')) !== held ||
      !isKnownMember(recorded)
    )
      continue;
    const member = canonicalMember(recorded);
    const key = setKey(member);
    if (listed.has(key)) continue;
    const group = groups.get(key);
    if (group) {
      group.weight += weight;
      group.count++;
    } else groups.set(key, { member, weight, count: 1 });
  }
  return [
    ...usage.map(({ share, item, ability, moves }) => ({
      item,
      ability,
      moves,
      evidence: `${Math.round(share * 100)}%`,
    })),
    ...[...groups.values()]
      .sort((a, b) => b.weight - a.weight)
      .map(({ member: { item, ability, moves }, count }) => ({
        item,
        ability,
        moves,
        evidence: count === 1 ? '1 team' : `${count} teams`,
      })),
  ];
}

const topNames = (shares: Record<string, number>, count: number): string[] =>
  Object.entries(shares)
    .sort(([, a], [, b]) => b - a)
    .slice(0, count)
    .map(([name]) => name);

function ladderSet(
  name: string,
  regulation: string,
  ladder?: LadderData
): Member | null {
  const row = usableLadder(regulation, ladder)?.usage?.[pokemonId(name)];
  if (!row || !Object.keys(row.moves).length) return null;
  return buildMember(name, {
    item: topNames(row.items, 1)[0] ?? null,
    ability: topNames(row.abilities, 1)[0] ?? null,
    moves: topNames(row.moves, 4),
  });
}

export function likelySet(
  name: string,
  teams: Team[],
  regulation: string,
  build?: Pick<Member, 'item' | 'ability' | 'moves'>,
  ladder?: LadderData,
  item?: string
): {
  member: Member;
  fromLadder: boolean;
  spreadNote: '' | 'most used spread' | 'inferred spread';
} | null {
  const holding = (set: Member | null) =>
    set && item ? { ...set, pokemon: name, item } : set;
  const recordedSet =
    (build && buildMember(name, build)) ??
    (item
      ? commonSet(
          name,
          teams,
          regulation,
          (member) => normalize(member.item ?? '') === normalize(item)
        )
      : null) ??
    holding(commonSet(name, teams, regulation));
  const fromLadder = !recordedSet;
  const found = recordedSet ?? holding(ladderSet(name, regulation, ladder));
  if (!found) return null;
  const set = fromLadder
    ? {
        ...found,
        nature: likelyNature(found, teams, regulation, ladder) ?? null,
      }
    : found;
  if (set.spread) return { member: set, fromLadder, spreadNote: '' };
  const [recorded] = catalogSpreadSuggestions(
    set,
    teams,
    regulation,
    1,
    [],
    fromLadder ? ladder : undefined,
    true
  );
  if (recorded)
    return {
      member: { ...set, nature: recorded.nature, spread: recorded.spread },
      fromLadder,
      spreadNote: 'most used spread',
    };
  const inferred = standardSpreadSuggestion(
    set.nature
      ? set
      : { ...set, nature: likelyNature(set, teams, regulation) ?? null }
  );
  return inferred
    ? {
        member: { ...set, nature: inferred.nature, spread: inferred.spread },
        fromLadder,
        spreadNote: 'inferred spread',
      }
    : { member: set, fromLadder, spreadNote: '' };
}

export function opposingItems(
  name: string,
  teams: Team[],
  regulation: string,
  first: string | null,
  builds: readonly UsageBuild[],
  ladder?: LadderData
): string[] {
  const weights = new Map<string, number>();
  for (const { member, weight } of weightedSets(
    name,
    teams,
    regulation,
    legalIn(regulation)
  )) {
    const item = canonicalName('item', member.item ?? '');
    weights.set(item, (weights.get(item) ?? 0) + weight);
  }
  const row = usableLadder(regulation, ladder)?.usage?.[pokemonId(name)];
  const found = new Set(
    [
      first ?? '',
      ...builds.map(({ item }) => item),
      ...[...weights].sort(([, a], [, b]) => b - a).map(([item]) => item),
      ...topNames(row?.items ?? {}, ITEMS),
    ].flatMap((item) => knownName('item', canonicalName('item', item)) ?? [])
  );
  return [...found].slice(0, ITEMS);
}

export function threatSets(
  teams: Team[],
  regulation: string,
  buildOf?: (name: string) => UsageBuild | undefined
): Member[] {
  const cached = threatCache.get(teams);
  if (cached && cached.regulation === regulation) return cached.sets;
  // ponytail: one synchronous pass of 20 likelySet calls (about 0.4 s on a laptop, once per catalog); split it across timers if the first open stutters on the phone.
  const sets = opposingNames(teams, regulation)
    .slice(0, THREATS)
    .flatMap(
      (name) =>
        likelySet(name, teams, regulation, buildOf?.(name))?.member ?? []
    );
  threatCache.set(teams, { regulation, sets });
  return sets;
}

export interface MatchupCell {
  kind: 'bulk' | 'power';
  label: string;
  outcome: string;
  move?: string;
  damage?: string;
  tags: string[];
  tone: '' | 'success' | 'warning' | 'error';
}

const range = (hit: Hit) => `${hit.min}–${hit.max}%`;
const toneOf = (hit: Hit): MatchupCell['tone'] =>
  hit.min >= 100 && !hit.guard ? 'error' : hit.max >= 100 ? 'warning' : '';

const hitsToKo = (hit: Hit) => {
  if (hit.guard) return 1.5;
  const found = hit.ko.match(/(\d+|O)HKO/);
  return found ? (found[1] === 'O' ? 1 : Number(found[1])) : Infinity;
};

const quickest = (all: readonly Hit[]): Hit[] => {
  const best = Math.min(...all.map(hitsToKo));
  return all.filter((hit) => hitsToKo(hit) === best);
};

const takenHit = (all: readonly Hit[]): Hit | undefined =>
  strongest(quickest(all));

export function dealtHit(all: readonly Hit[]): Hit | undefined {
  const found = quickest(all);
  if (!found.length || hitsToKo(found[0]) >= 2) return strongest(found);
  return found.reduce((pick, hit) => (hit.max < pick.max ? hit : pick));
}

export interface MatchupRow {
  member: Member;
  taken: Hit[];
  dealt: Hit[];
  takes?: Hit;
  deals?: Hit;
  speed?: number;
  opposing?: number;
  order: 'faster' | 'slower' | 'tie' | null;
}

function damageCell(kind: 'bulk' | 'power', hit: Hit | undefined): MatchupCell {
  const bulk = kind === 'bulk';
  const label = bulk ? 'Takes' : 'Deals';
  if (!hit)
    return {
      kind,
      label,
      outcome: bulk ? 'No damage' : 'No damaging move',
      tags: [],
      tone: bulk ? 'success' : '',
    };
  const walled = hitsToKo(hit) > 2 && (hit.max < 50 || !hit.ko);
  return {
    kind,
    label,
    outcome: walled
      ? bulk
        ? 'Walls'
        : 'Walled'
      : hit.ko.charAt(0).toUpperCase() + hit.ko.slice(1),
    move: hit.move,
    damage: range(hit),
    tags: [
      ...hit.notes,
      ...(hit.priority > 0 ? ['Priority'] : []),
      ...(hit.weather ? [hit.weather] : []),
      ...(walled ? [] : hit.later),
    ],
    tone: bulk
      ? walled
        ? 'success'
        : toneOf(hit)
      : hit.min >= 100 && !hit.guard
        ? 'success'
        : '',
  };
}

export function speedLabel(row: MatchupRow, trickRoom: boolean): string {
  const { order, speed = 0, opposing = 0 } = row;
  if (order === null) return 'Speed';
  if (order === 'tie') return 'Speed tie';
  if (trickRoom) return order === 'faster' ? 'Moves first' : 'Moves second';
  if (order === 'faster') return speed > opposing * 2 ? '2× faster' : 'Faster';
  return opposing > speed * 2 ? '2× slower' : 'Slower';
}

export function matchupCells(row: MatchupRow): MatchupCell[] {
  return [damageCell('bulk', row.takes), damageCell('power', row.deals)];
}

export type MatchupConditions = HitConditions & { trickRoom: boolean };

interface ConditionOptions {
  trickRoom: boolean;
  intimidate: boolean;
  weathers: BattleWeather[];
  terrains: BattleTerrain[];
}

export function conditionOptions(
  members: readonly Member[],
  opponent: Member
): ConditionOptions {
  const sets = [...members, opponent];
  const fields = sets.map(fieldSetBy);
  return {
    trickRoom: sets.some((set) => set.moves.includes('Trick Room')),
    intimidate: sets.some(intimidates),
    weathers: [...new Set(fields.flatMap(({ weather }) => weather ?? []))],
    terrains: [...new Set(fields.flatMap(({ terrain }) => terrain ?? []))],
  };
}

export function isMega(set: Member): boolean {
  const { pokemon, error } = resolveBattleForm(set);
  return !error && isMegaSpecies(pokemon);
}

export const beforeMega = (set: Member): Member & { unevolved: true } => ({
  ...set,
  pokemon: baseForm(set.pokemon),
  unevolved: true,
});

export type FieldKind = keyof BattleField;

function startingField(member: Member, opponent: Member): BattleField {
  const own = autoField(member);
  const theirs = autoField(opponent);
  const [mega, opposingMega] = [member, opponent].map(isMega);
  const setsLast =
    mega === opposingMega
      ? (battleSpeed(member) ?? 0) < (battleSpeed(opponent) ?? 0)
      : mega;
  const [last, first] = setsLast ? [own, theirs] : [theirs, own];
  return {
    weather: last.weather ?? first.weather,
    terrain: last.terrain ?? first.terrain,
  };
}

export function inForce(
  kind: FieldKind,
  value: string,
  members: readonly Member[],
  opponent: Member,
  field: BattleField
): boolean {
  if (field[kind]) return field[kind] === value;
  const [starting, ...others] = new Set(
    members.map((member) => startingField(member, opponent)[kind])
  );
  return (
    (others.length || !starting ? autoField(opponent)[kind] : starting) ===
    value
  );
}

export function toggled<K extends FieldKind>(
  kind: K,
  value: NonNullable<BattleField[K]>,
  members: readonly Member[],
  opponent: Member,
  field: BattleField
): BattleField[K] | 'None' | null {
  if (!inForce(kind, value, members, opponent, field)) return value;
  return inForce(kind, value, members, opponent, {}) ? 'None' : null;
}

export function matchupRows(
  members: readonly Member[],
  opponent: Member,
  format: BattleFormat,
  conditions: MatchupConditions = { trickRoom: false, intimidate: true }
): MatchupRow[] {
  const [first, second] = conditions.trickRoom
    ? (['slower', 'faster'] as const)
    : (['faster', 'slower'] as const);
  return members.map((member) => {
    const starting = startingField(member, opponent);
    const field = {
      ...conditions,
      weather: conditions.weather ?? starting.weather,
      terrain: conditions.terrain ?? starting.terrain,
    };
    const speed = battleSpeed(member, field);
    const opposing = battleSpeed(opponent, field);
    const taken = hits(opponent, member, format, field);
    const dealt = hits(member, opponent, format, field);
    return {
      member,
      taken,
      dealt,
      takes: takenHit(taken),
      deals: dealtHit(dealt),
      speed,
      opposing,
      order:
        speed === undefined || opposing === undefined
          ? null
          : speed > opposing
            ? first
            : speed < opposing
              ? second
              : 'tie',
    };
  });
}

export function setMatchups(
  set: Member,
  threats: readonly Member[],
  format: BattleFormat
): { pokemon: string; row: MatchupRow }[] {
  if (resolveBattleForm(set).error) return [];
  const id = pokemonId(set.pokemon);
  return threats
    .filter((threat) => pokemonId(threat.pokemon) !== id)
    .map((threat) => ({
      pokemon: resolveBattleForm(threat).pokemon,
      row: matchupRows([set], threat, format)[0],
    }));
}
