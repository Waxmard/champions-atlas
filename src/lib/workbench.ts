import { z } from 'zod';
import {
  MAX_TEAM_MEGAS,
  isPasteUrl,
  megaStoneTargets,
  normalize,
  voteWeights,
  type Member,
  type Team,
} from './catalog.ts';
import { formId, isMegaSpecies, pokemonId } from './pokemon-names.ts';
import type { BattleFormat } from './battle-format.ts';
import type { UsageRow } from './ladder.ts';
import { battleSpecies, resolveBattleForm } from './battle-forms.ts';
import { withRegulationFallback } from './rosters.ts';
import { abilitiesFor, championsItemsFor, movepoolFor } from './movepools.ts';
import {
  NATURES,
  canonicalNature,
  normalizeSet,
  normalizeSpread,
  parseCustomPaste,
} from './paste.ts';
import { canonicalMember } from './member-validation.ts';
import {
  rankFavoriteTeams,
  type FavoriteTeamSource,
} from './swap-suggestions.ts';
import {
  pasteUrlSchema,
  regulationInferenceSchema,
  reportSchema,
  sourceSchema,
  spreadSourceSchema,
  textSchema,
} from './spread-provenance.ts';
import type { TeamStore } from './team-store.ts';

export const savedFavoritesKey = 'champions-atlas:saved-favorites:v1';
export const savedSortKey = 'champions-atlas:saved-sort:v1';
export const wishlistSortKey = 'champions-atlas:wishlist-sort:v1';
export const wishlistEvsKey = 'champions-atlas:wishlist-evs:v1';
export const browseStorageKey = 'champions-atlas:browse:v1';
export const browseKeys = ['member', 'page', 'new', 'reg', 'evs', 'sort'];

export function setText(member: Member) {
  return (
    (member.set && normalizeSet(member.set)) ||
    [
      member.pokemon + (member.item ? ` @ ${member.item}` : ''),
      member.ability && `Ability: ${member.ability}`,
      member.nature && `${member.nature} Nature`,
      member.spread && `EVs: ${normalizeSpread(member.spread)}`,
      ...member.moves.map((move) => `- ${move}`),
    ]
      .filter(Boolean)
      .join('\n')
  );
}

export const exportPaste = (members: Member[]) =>
  members.map(setText).join('\n\n');

export function generateUUID(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function newSavedTeam(team: Team): SavedTeam {
  return {
    id: generateUUID(),
    name: team.name,
    original: structuredClone({ ...team }),
    origin: 'catalog',
    members: structuredClone(team.members),
    changeSlot: null,
    sources: isPasteUrl(team.pasteUrl)
      ? [{ name: team.name, pasteUrl: team.pasteUrl }]
      : [],
  };
}

export function newCustomTeam(
  name: string,
  currentRegulation: string,
  paste: string,
  format: BattleFormat
): SavedTeam {
  if (!name.trim()) throw new Error('Give this team a name.');
  const id = generateUUID();
  const members = parseCustomPaste(paste);
  const storedPaste = exportPaste(members);
  return {
    id,
    name: name.trim(),
    original: structuredClone({
      id,
      name: name.trim(),
      regulation: currentRegulation,
      pasteUrl: '',
      members,
      paste: storedPaste,
      sheetIds: [],
      creator: '',
      publishedAt: '',
      replicaCode: null,
      replicaStatus: '',
      reports: [],
      pasteNotes: null,
      ...(format === 'singles' && { format }),
    }),
    origin: 'custom',
    members: structuredClone(members),
    changeSlot: null,
    sources: [],
  };
}

const rawMemberSchema = z.looseObject({
  pokemon: textSchema.refine((value) => Boolean(normalize(value))),
  item: textSchema.nullable(),
  ability: textSchema.nullable(),
  moves: z.array(textSchema).max(4),
  nature: textSchema.nullable(),
  spread: textSchema.nullable(),
  set: textSchema.optional(),
  spreadSource: spreadSourceSchema.optional(),
});
export const memberSchema = rawMemberSchema.transform(canonicalMember);
const membersSchema = z
  .array(memberSchema)
  .length(6)
  .refine(
    (members) =>
      new Set(members.map((member) => normalize(member.pokemon))).size === 6
  );
export const originalSchema = z.looseObject({
  id: textSchema,
  name: textSchema,
  regulation: textSchema,
  pasteUrl: z.union([z.literal(''), pasteUrlSchema]),
  members: membersSchema,
  paste: textSchema.nullable(),
  reports: z.array(reportSchema).max(100).optional(),
  sheetIds: z.array(textSchema).max(100).optional(),
  creator: textSchema.optional(),
  publishedAt: textSchema.optional(),
  replicaCode: textSchema.nullable().optional(),
  replicaStatus: textSchema.optional(),
  pasteNotes: textSchema.nullable().optional(),
  pasteError: textSchema.optional(),
  regulationInference: regulationInferenceSchema.optional(),
  format: z.literal('singles').optional(),
});
const storedTeamSchema = z.object({
  id: textSchema,
  name: textSchema,
  original: originalSchema,
  members: membersSchema,
  changeSlot: z.number().int().min(0).max(5).nullable().default(null),
  sources: z.array(sourceSchema).max(100),
  origin: z.enum(['catalog', 'custom']).optional(),
  collection: z.enum(['my-teams', 'wishlist', 'saved', 'favorites']).optional(),
  wishlistOrder: z.number().int().safe().optional(),
  savedOrder: z.number().int().safe().optional(),
  favoriteOrder: z.number().int().safe().optional(),
  favorite: z.literal(true).optional(),
  current: z.literal(true).optional(),
  record: z
    .object({
      wins: z.number().int().min(0).max(9999),
      losses: z.number().int().min(0).max(9999),
    })
    .optional(),
  recordedCopies: z
    .record(textSchema, textSchema)
    .refine((copies) => Object.keys(copies).length <= 6)
    .optional(),
});
type StoredTeam = z.infer<typeof storedTeamSchema>;
export type SavedTeam = Omit<StoredTeam, 'collection' | 'favoriteOrder'> & {
  collection?: 'wishlist';
};
const savedTeamSchema = storedTeamSchema.transform(
  ({ collection, favoriteOrder, ...team }): SavedTeam => {
    if (collection === 'wishlist') return { ...team, collection };
    if (collection !== 'favorites') return team;
    return {
      ...team,
      favorite: true,
      ...(favoriteOrder === undefined ? {} : { savedOrder: favoriteOrder }),
    };
  }
);
export const MAX_SAVED_TEAMS = 2000;
export const savedTeamsReadError =
  'Saved teams could not be read. Existing data has been left untouched.';
const savedTeamsSchema = z.array(savedTeamSchema).max(MAX_SAVED_TEAMS);

export const orderKeyOf = (team: Pick<SavedTeam, 'collection'>) =>
  team.collection === 'wishlist' ? 'wishlistOrder' : 'savedOrder';

export function assertUniqueTeamIds(teams: readonly Pick<SavedTeam, 'id'>[]) {
  if (new Set(teams.map((team) => team.id)).size !== teams.length)
    throw new Error(
      'Duplicate saved team IDs. Existing data has been left untouched.'
    );
}

export function parseSavedTeams(value: unknown): SavedTeam[] {
  const result = savedTeamsSchema.safeParse(value);
  if (!result.success) throw new Error(savedTeamsReadError);
  assertUniqueTeamIds(result.data);
  return result.data;
}

export function savedWith(
  teams: readonly SavedTeam[],
  team: SavedTeam
): SavedTeam[] {
  const [candidate] = parseSavedTeams([team]);
  const previous = teams.find((entry) => entry.id === candidate.id);
  const key = orderKeyOf(candidate);
  const order =
    previous && orderKeyOf(previous) === key ? previous[key] : undefined;
  delete candidate.wishlistOrder;
  delete candidate.savedOrder;
  if (order !== undefined) candidate[key] = order;
  const nextTeam = previous
    ? { ...candidate, original: previous.original, origin: previous.origin }
    : candidate;
  return previous && orderKeyOf(previous) === key
    ? teams.map((entry) => (entry.id === candidate.id ? nextTeam : entry))
    : [...teams.filter((entry) => entry.id !== candidate.id), nextTeam];
}

export function saveTeam(
  store: TeamStore,
  team: SavedTeam
): Promise<readonly SavedTeam[]> {
  return store.update((saved) => ({ teams: savedWith(saved, team) }));
}

export function rosterConflict(
  member: Member,
  members: Member[],
  slot: number
): 'duplicate' | 'mega' | null {
  const others = members.filter((_, index) => index !== slot);
  const form = formId(member.pokemon);
  if (others.some((other) => formId(other.pokemon) === form))
    return 'duplicate';
  if (
    isMegaSpecies(member.pokemon) &&
    others.filter((other) => isMegaSpecies(other.pokemon)).length >=
      MAX_TEAM_MEGAS
  )
    return 'mega';
  return null;
}

export interface CatalogSuggestion {
  value: string;
  currentCount: number;
  totalCount: number;
  score?: number;
  original?: true;
  inGame?: true;
  favorite?: true;
}

export function favoriteMembersFor(
  target: Pick<Member, 'pokemon'>,
  favoriteTeams: readonly FavoriteTeamSource[],
  teammates: Member[] = []
): { member: Member; teamName: string }[] {
  const id = pokemonId(target.pokemon);
  if (!id) return [];
  const matches: { member: Member; teamName: string }[] = [];
  for (const { team } of rankFavoriteTeams(favoriteTeams, teammates)) {
    for (const member of team.members) {
      if (pokemonId(member.pokemon) === id)
        matches.push({ member, teamName: team.name });
    }
  }
  return matches;
}

export function originalMemberFor(
  self: Member,
  originals: Member[]
): Member | undefined {
  const exact = originals.find(
    (member) => normalize(member.pokemon) === normalize(self.pokemon)
  );
  if (exact) return exact;
  const form = resolveBattleForm(self);
  if (form.error) return;
  return originals.find((member) => {
    const originalForm = resolveBattleForm(member);
    return !originalForm.error && originalForm.pokemon === form.pokemon;
  });
}

export function catalogSuggestions(
  target: string | Member,
  teams: Team[],
  currentRegulation: string,
  teammates: Member[] = [],
  originalMember?: Member,
  inGameMember?: Member,
  favoriteTeams: readonly FavoriteTeamSource[] = [],
  usage: readonly UsageRow[] = []
) {
  const isSimple = typeof target === 'string';
  const targetMember: Member = isSimple
    ? {
        pokemon: target,
        item: null,
        ability: null,
        moves: [],
        nature: null,
        spread: null,
      }
    : target;
  const normTarget = formId(targetMember.pokemon);
  const baseTarget = pokemonId(targetMember.pokemon);
  const teammateItems = new Set(
    teammates.map((member) => normalize(member.item ?? '')).filter(Boolean)
  );
  const items = new Map<string, CatalogSuggestion>();
  const abilities = new Map<string, CatalogSuggestion>();
  const moves = new Map<string, CatalogSuggestion>();
  const natures = new Map<string, CatalogSuggestion>();
  const add = (
    values: Map<string, CatalogSuggestion>,
    value: string | null,
    score: number,
    current: boolean
  ) => {
    if (!value || !normalize(value)) return;
    const key = normalize(value);
    const existing = values.get(key);
    if (existing) {
      existing.totalCount++;
      if (score > 0) existing.score = (existing.score || 0) + score;
      if (current) existing.currentCount++;
    } else {
      const entry: CatalogSuggestion = {
        value,
        currentCount: current ? 1 : 0,
        totalCount: 1,
      };
      if (score > 0) entry.score = score;
      values.set(key, entry);
    }
  };
  const eq = (a: string | null, b: string | null) =>
    Boolean(a && b && normalize(a) === normalize(b));
  const weight = voteWeights(teams, currentRegulation);
  const matches: { regulation: string; team: Team; member: Member }[] = [];
  for (const team of teams) {
    for (const member of team.members) {
      const match =
        isSimple && !teammates.length
          ? formId(member.pokemon) === normTarget
          : pokemonId(member.pokemon) === baseTarget;
      if (match) matches.push({ regulation: team.regulation, team, member });
    }
  }
  for (const {
    entry: { team, member },
    weight: fallbackWeight,
  } of withRegulationFallback(matches, currentRegulation)) {
    const teamWeight =
      (team.regulation === 'Unknown' ? 0 : weight(team)) * fallbackWeight;
    const isCurrent = team.regulation === currentRegulation;
    let teamSim = 0;
    if (teammates.length) {
      for (const t of teammates) {
        if (
          team.members.some(
            (m) => pokemonId(m.pokemon) === pokemonId(t.pokemon)
          )
        )
          teamSim += 3;
      }
    }
    const normMember = formId(member.pokemon);
    const baseScore =
      isSimple && !teammates.length
        ? 0
        : teamSim + (normMember === normTarget ? 2 : 1) + (isCurrent ? 2 : 1);

    const im = eq(targetMember.item, member.item) ? 4 : 0;
    const am = eq(targetMember.ability, member.ability) ? 2 : 0;
    const nm = eq(targetMember.nature, member.nature) ? 2 : 0;
    const sm = eq(targetMember.spread, member.spread) ? 3 : 0;
    const sharedMoves =
      targetMember.moves?.filter((mv) =>
        member.moves.some((om) => normalize(mv) === normalize(om))
      ).length || 0;
    const mm = sharedMoves * 1.5;
    const natureScore =
      (isSimple && !teammates.length) || teamWeight === 0
        ? 0
        : 4 ** (sharedMoves + (im ? 1 : 0) + (am ? 0.5 : 0)) *
          (1 + Math.log1p(teamWeight));

    if (
      !teammateItems.has(normalize(member.item ?? '')) &&
      (!battleSpecies(targetMember.pokemon) ||
        resolveBattleForm({
          pokemon: targetMember.pokemon,
          item: member.item,
          ability: null,
        }).error === null)
    )
      add(
        items,
        member.item,
        (baseScore + am + nm + sm + mm) * teamWeight,
        isCurrent
      );
    add(
      abilities,
      member.ability,
      (baseScore + im + nm + sm + mm) * teamWeight,
      isCurrent
    );
    add(natures, member.nature, natureScore, isCurrent);
    for (const move of member.moves) {
      add(moves, move, (baseScore + im + am + nm + sm) * teamWeight, isCurrent);
    }
  }

  const ownStones = new Set<string>();
  for (const item of championsItemsFor(targetMember.pokemon)) {
    const key = normalize(item);
    if (megaStoneTargets(item)) ownStones.add(key);
    if (!teammateItems.has(key) && !items.has(key))
      items.set(key, { value: item, currentCount: 0, totalCount: 0 });
  }
  for (const ability of abilitiesFor(targetMember.pokemon)) {
    const key = normalize(ability);
    if (!abilities.has(key))
      abilities.set(key, { value: ability, currentCount: 0, totalCount: 0 });
  }
  for (const move of movepoolFor(targetMember.pokemon)) {
    const key = normalize(move);
    if (!moves.has(key))
      moves.set(key, { value: move, currentCount: 0, totalCount: 0 });
  }
  if (battleSpecies(targetMember.pokemon)) {
    for (const nature of NATURES) {
      const key = normalize(nature);
      if (!natures.has(key))
        natures.set(key, { value: nature, currentCount: 0, totalCount: 0 });
    }
  }

  const original =
    originalMember && originalMemberFor(targetMember, [originalMember]);
  const inGame =
    inGameMember &&
    pokemonId(inGameMember.pokemon) === pokemonId(targetMember.pokemon)
      ? inGameMember
      : undefined;
  const favorites = favoriteMembersFor(
    targetMember,
    favoriteTeams,
    teammates
  ).map(({ member }) => member);
  const rank = (
    values: Map<string, CatalogSuggestion>,
    originalValues: (string | null)[] = [],
    inGameValues: (string | null)[] = [],
    favoriteValues: (string | null)[] = [],
    field?: keyof UsageRow
  ) => {
    const blend = new Map<string, number>();
    if (field && usage.length) {
      const keys = [...values.keys()];
      const scoreTotal = keys.reduce(
        (sum, key) => sum + (values.get(key)?.score || 0),
        0
      );
      const tables = usage
        .map((row) => ({
          shares: row[field],
          total: keys.reduce((sum, key) => sum + (row[field][key] ?? 0), 0),
        }))
        .filter(({ total }) => total > 0);
      if (tables.length)
        for (const key of keys)
          blend.set(
            key,
            ((scoreTotal ? (values.get(key)?.score || 0) / scoreTotal : 0) +
              tables.reduce(
                (sum, { shares, total }) => sum + (shares[key] ?? 0) / total,
                0
              ) /
                tables.length) /
              2
          );
    }
    const promoted: CatalogSuggestion[] = [];
    const promote = (
      value: string | null,
      source: 'original' | 'inGame' | 'favorite'
    ) => {
      const key = normalize(value ?? '');
      if (!value || !key || key === 'unknown') return;
      const existing = promoted.find((entry) => normalize(entry.value) === key);
      if (existing) {
        if (source === 'original') existing.original = true;
        else if (source === 'inGame') existing.inGame = true;
        else existing.favorite = true;
        return;
      }
      promoted.push({
        ...(values.get(key) ?? { value, currentCount: 0, totalCount: 0 }),
        ...(source === 'original'
          ? { original: true }
          : source === 'inGame'
            ? { inGame: true }
            : { favorite: true }),
      });
      values.delete(key);
    };
    originalValues.forEach((value) => promote(value, 'original'));
    inGameValues.forEach((value) => promote(value, 'inGame'));
    favoriteValues.forEach((value) => promote(value, 'favorite'));
    return [
      ...promoted,
      ...[...values.values()].sort(
        (a, b) =>
          (blend.get(normalize(b.value)) ?? 0) -
            (blend.get(normalize(a.value)) ?? 0) ||
          (b.score || 0) - (a.score || 0) ||
          b.currentCount - a.currentCount ||
          b.totalCount - a.totalCount ||
          Number(ownStones.has(normalize(b.value))) -
            Number(ownStones.has(normalize(a.value))) ||
          a.value.localeCompare(b.value)
      ),
    ];
  };
  const inGameNature = canonicalNature(inGame?.nature ?? null) ?? null;

  return {
    items: rank(
      items,
      [original?.item ?? null],
      [inGame?.item ?? null],
      favorites
        .map((m) => m.item)
        .filter((item) => !teammateItems.has(normalize(item ?? ''))),
      'items'
    ),
    abilities: rank(
      abilities,
      [original?.ability ?? null],
      [inGame?.ability ?? null],
      favorites.map((m) => m.ability),
      'abilities'
    ),
    moves: rank(
      moves,
      original?.moves,
      inGame?.moves,
      favorites.flatMap((m) => m.moves),
      'moves'
    ),
    natures: rank(
      natures,
      [canonicalNature(original?.nature ?? null) ?? null],
      [inGameNature],
      favorites.map((m) => canonicalNature(m.nature) ?? null)
    ),
  };
}
