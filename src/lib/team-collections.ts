import { teamFormat, type BattleFormat } from './battle-format.ts';
import {
  isPasteUrl,
  teamHeading,
  youtubeVideoId,
  type Report,
  type Team,
} from './catalog.ts';
import { inGameId, matchingCopy, type CurrentSet } from './current-sets.ts';
import type { PokepastePayload } from './pokepaste.ts';
import { canonicalSnapshot } from './team-history.ts';
import {
  SavedTeamError,
  type TeamChange,
  type TeamStore,
} from './team-store.ts';
import {
  newCustomTeam,
  newSavedTeam,
  orderKeyOf,
  savedWith,
  type SavedTeam,
} from './workbench.ts';

export const isSavedTeam = (team: SavedTeam): boolean =>
  team.collection !== 'wishlist';

export const savedFormat = (team: SavedTeam): BattleFormat =>
  teamFormat(team.original);

const hasSetEdits = (team: Pick<SavedTeam, 'members' | 'original'>): boolean =>
  canonicalSnapshot(team.members) !== canonicalSnapshot(team.original.members);

export const isWishlistBookmark = (
  entry: SavedTeam,
  format: BattleFormat
): boolean =>
  entry.collection === 'wishlist' &&
  savedFormat(entry) === format &&
  !hasSetEdits(entry);

export const savedTeamHeading = (entry: SavedTeam) =>
  teamHeading(
    entry.name,
    entry.origin === 'custom' && !entry.original.reports?.length
      ? null
      : entry.original
  );

export type WinLossRecord = NonNullable<SavedTeam['record']>;

export function recordSummary({ wins, losses }: WinLossRecord): {
  text: string;
  label: string;
  rate: number | null;
} {
  const games = wins + losses;
  const rate = games ? Math.round((wins / games) * 100) : null;
  return {
    text: `${wins}W – ${losses}L${rate === null ? '' : ` · ${rate}%`}`,
    label: `${wins} ${wins === 1 ? 'win' : 'wins'}, ${losses} ${losses === 1 ? 'loss' : 'losses'}${rate === null ? '' : `, ${rate}% win rate`}`,
    rate,
  };
}

const played = ({ record }: SavedTeam) =>
  record ? record.wins + record.losses : 0;
const winRate = (team: SavedTeam) =>
  played(team) ? (team.record?.wins ?? 0) / played(team) : -1;

const byWinRate = (a: SavedTeam, b: SavedTeam) =>
  winRate(b) - winRate(a) || played(b) - played(a);

export function sortByWinRate(teams: readonly SavedTeam[]): SavedTeam[] {
  return [...teams].sort(byWinRate);
}

export function sortByRecency(
  teams: readonly SavedTeam[],
  storedIds: readonly string[]
): SavedTeam[] {
  const ranks = new Map(storedIds.map((id, index) => [id, index]));
  return [...teams].sort(
    (a, b) => (ranks.get(b.id) ?? -1) - (ranks.get(a.id) ?? -1)
  );
}

export const currentFirst = (teams: readonly SavedTeam[]): SavedTeam[] =>
  [...teams].sort((a, b) => Number(!!b.current) - Number(!!a.current));

export interface GameTally {
  teamId: string;
  wins: number;
  losses: number;
}

export interface ShortcutTeam {
  id: string;
  name: string;
  format: BattleFormat;
  wins: number;
  losses: number;
}

export async function applyGameResults(
  store: TeamStore,
  results: GameTally[]
): Promise<boolean> {
  const tallies = new Map(results.map((result) => [result.teamId, result]));
  const outcome = { changed: false };
  await store.update((saved) => {
    outcome.changed = false;
    const teams = saved.map((team) => {
      const tally = tallies.get(team.id);
      if (!tally || !(tally.wins || tally.losses)) return team;
      outcome.changed = true;
      const record = team.record ?? { wins: 0, losses: 0 };
      return {
        ...team,
        record: {
          wins: Math.min(9999, record.wins + tally.wins),
          losses: Math.min(9999, record.losses + tally.losses),
        },
      };
    });
    return outcome.changed ? { teams } : null;
  });
  return outcome.changed;
}

export async function rememberRecordedCopies(
  store: TeamStore,
  id: string,
  sets: readonly CurrentSet[],
  preferred: Readonly<Record<string, string>> = {}
): Promise<boolean> {
  let changed = false;
  await store.update((saved) => {
    changed = false;
    const team = saved.find((entry) => entry.id === id);
    if (!team) return null;
    const recordedCopies: Record<string, string> = {};
    for (const member of team.members) {
      const key = inGameId(member);
      const previous = team.recordedCopies?.[key];
      const copy =
        preferred[key] ??
        matchingCopy(sets, member, previous, {
          members: team.members,
          format: savedFormat(team),
        })?.id ??
        previous;
      if (copy) recordedCopies[key] = copy;
    }
    if (
      canonicalSnapshot(recordedCopies) ===
      canonicalSnapshot(team.recordedCopies ?? {})
    )
      return null;
    changed = true;
    return {
      teams: saved.map((entry) =>
        entry === team ? { ...team, recordedCopies } : entry
      ),
    };
  });
  return changed;
}

export async function forgetRecordedCopy(
  store: TeamStore,
  copy: string
): Promise<boolean> {
  let changed = false;
  await store.update((saved) => {
    const uses = (team: SavedTeam) =>
      Object.values(team.recordedCopies ?? {}).includes(copy);
    changed = saved.some(uses);
    if (!changed) return null;
    return {
      teams: saved.map((team) =>
        uses(team)
          ? {
              ...team,
              recordedCopies: Object.fromEntries(
                Object.entries(team.recordedCopies ?? {}).filter(
                  ([, id]) => id !== copy
                )
              ),
            }
          : team
      ),
    };
  });
  return changed;
}

export function shortcutTeam(
  store: TeamStore,
  format: BattleFormat
): ShortcutTeam | null {
  const team = orderedSaved(store.teams(), format)[0];
  return team
    ? {
        id: team.id,
        name: savedTeamHeading(team).title,
        format,
        ...(team.record ?? { wins: 0, losses: 0 }),
      }
    : null;
}

export const displaySavedTeam = (entry: SavedTeam): Team =>
  ({
    sheetIds: [],
    creator: '',
    publishedAt: '',
    replicaCode: null,
    replicaStatus: '',
    reports: [],
    pasteNotes: null,
    ...entry.original,
    name: entry.name,
    members: entry.members,
  }) as Team;

const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function orderedCollection(
  teams: readonly SavedTeam[],
  orderKey: 'wishlistOrder' | 'savedOrder',
  format: BattleFormat
): SavedTeam[] {
  return currentFirst(
    teams
      .filter(
        (team) => orderKeyOf(team) === orderKey && savedFormat(team) === format
      )
      .reverse()
      .sort((a, b) => {
        const rankA = a[orderKey];
        const rankB = b[orderKey];
        if (rankA === undefined) return rankB === undefined ? 0 : -1;
        if (rankB === undefined) return 1;
        return rankA - rankB || compareIds(a.id, b.id);
      })
  );
}

function reorderCollection(
  store: TeamStore,
  orderedIds: string[],
  expectedIds: string[],
  orderKey: 'wishlistOrder' | 'savedOrder',
  label: 'Wishlist' | 'Saved',
  format: BattleFormat
): Promise<readonly SavedTeam[] | null> {
  const outcome = { changed: false };
  return store
    .update((saved) => {
      const currentIds = orderedCollection(saved, orderKey, format).map(
        (team) => team.id
      );
      if (
        currentIds.length !== expectedIds.length ||
        currentIds.some((id, index) => id !== expectedIds[index])
      )
        throw new SavedTeamError(
          `${label} changed elsewhere. Refresh before reordering.`
        );
      const currentIdSet = new Set(currentIds);
      if (
        orderedIds.length !== currentIds.length ||
        new Set(orderedIds).size !== currentIds.length ||
        orderedIds.some((id) => !currentIdSet.has(id))
      )
        throw new SavedTeamError(
          `Could not reorder ${label}. Refresh the list and try again.`
        );
      if (orderedIds.every((id, index) => id === currentIds[index]))
        return null;
      outcome.changed = true;
      const ranks = new Map(orderedIds.map((id, index) => [id, index]));
      return {
        teams: saved.map((team) =>
          ranks.has(team.id)
            ? { ...team, [orderKey]: ranks.get(team.id) }
            : team
        ),
      };
    })
    .then((list) => (outcome.changed ? list : null));
}

export const orderedWishlist = (
  teams: readonly SavedTeam[],
  format: BattleFormat
): SavedTeam[] => orderedCollection(teams, 'wishlistOrder', format);

export function reorderWishlist(
  store: TeamStore,
  orderedIds: string[],
  expectedIds: string[],
  format: BattleFormat
): Promise<readonly SavedTeam[] | null> {
  return reorderCollection(
    store,
    orderedIds,
    expectedIds,
    'wishlistOrder',
    'Wishlist',
    format
  );
}

export const orderedSaved = (
  teams: readonly SavedTeam[],
  format: BattleFormat
): SavedTeam[] => orderedCollection(teams, 'savedOrder', format);

export function reorderSaved(
  store: TeamStore,
  orderedIds: string[],
  expectedIds: string[],
  format: BattleFormat
): Promise<readonly SavedTeam[] | null> {
  return reorderCollection(
    store,
    orderedIds,
    expectedIds,
    'savedOrder',
    'Saved',
    format
  );
}

interface Planned {
  id: string;
  change: TeamChange | null;
}

const saving = (teams: readonly SavedTeam[], team: SavedTeam): Planned => ({
  id: team.id,
  change: teams.includes(team) ? null : { teams: savedWith(teams, team) },
});

async function apply(
  store: TeamStore,
  plan: (teams: readonly SavedTeam[]) => Planned
): Promise<SavedTeam> {
  let id = '';
  const list = await store.update((teams) => {
    const planned = plan(teams);
    id = planned.id;
    return planned.change;
  });
  const saved = list.find((entry) => entry.id === id);
  if (!saved)
    throw new SavedTeamError('This team was not saved. Refresh the list.');
  return saved;
}

export function findTeamById(
  teams: readonly Team[],
  id: string
): Team | undefined {
  return (
    teams.find((team) => team.id === id) ??
    teams.find((team) => team.mergedIds?.includes(id))
  );
}

export function resolveCatalogTeam(
  identity: { id?: string; pasteUrl?: string },
  catalog: Team[]
): Team | undefined {
  const byId = identity.id && findTeamById(catalog, identity.id);
  if (byId) return byId;
  if (!identity.pasteUrl || !isPasteUrl(identity.pasteUrl)) return undefined;
  let match: Team | undefined;
  for (const team of catalog) {
    if (team.pasteUrl !== identity.pasteUrl) continue;
    if (match) return undefined;
    match = team;
  }
  return match;
}

export function wishlistedCatalogEntries(
  saved: readonly SavedTeam[],
  team: Pick<Team, 'id' | 'pasteUrl' | 'format'>
): SavedTeam[] {
  const pasteUrl = isPasteUrl(team.pasteUrl) ? team.pasteUrl : '';
  return saved.filter(
    (entry) =>
      isWishlistBookmark(entry, teamFormat(team)) &&
      (entry.original.id === team.id ||
        (pasteUrl !== '' && entry.original.pasteUrl === pasteUrl))
  );
}

export function addCatalogToWishlist(
  store: TeamStore,
  team: Team,
  video?: Report
): Promise<SavedTeam> {
  return apply(store, (teams) => wishlistAdd(teams, team, video));
}

function wishlistAdd(
  teams: readonly SavedTeam[],
  team: Team,
  video?: Report
): Planned {
  const existing = wishlistedCatalogEntries(teams, team)[0];
  const lists = (reports: readonly Report[] = []) =>
    !video ||
    reports.some(
      (report) =>
        youtubeVideoId(report.sourceUrl) === youtubeVideoId(video.sourceUrl)
    );
  if (!existing)
    return saving(teams, {
      ...newSavedTeam(
        video && !lists(team.reports)
          ? { ...team, reports: [...team.reports, video] }
          : team
      ),
      collection: 'wishlist' as const,
    });
  if (!video || lists(existing.original.reports))
    return { id: existing.id, change: null };
  const next = {
    ...existing,
    original: {
      ...existing.original,
      reports: [...(existing.original.reports ?? []), video],
    },
  };
  return {
    id: next.id,
    change: {
      teams: teams.map((entry) => (entry === existing ? next : entry)),
    },
  };
}

export function addPokepasteToWishlist(
  store: TeamStore,
  payload: PokepastePayload,
  currentRegulation: string,
  catalog: Team[],
  format: BattleFormat
): Promise<SavedTeam> {
  return apply(store, (teams) => {
    const existing = teams.find(
      (entry) =>
        isWishlistBookmark(entry, format) &&
        entry.original.pasteUrl === payload.url
    );
    if (existing) return { id: existing.id, change: null };
    const team = resolveCatalogTeam({ pasteUrl: payload.url }, catalog);
    if (team) return wishlistAdd(teams, team);
    const custom = newCustomTeam(
      payload.title,
      currentRegulation,
      payload.paste,
      format
    );
    return saving(teams, {
      ...custom,
      collection: 'wishlist',
      original: {
        ...custom.original,
        pasteUrl: payload.url,
        ...(payload.report && { reports: [payload.report] }),
      },
      sources: [{ name: payload.title, pasteUrl: payload.url }],
    });
  });
}

function promote(teams: readonly SavedTeam[], id: string): Planned {
  const entry = teams.find((team) => team.id === id);
  if (!entry)
    throw new SavedTeamError(
      'This Wishlist team is no longer saved. Refresh the list.'
    );
  if (isSavedTeam(entry)) return { id, change: null };
  const promoted = { ...entry };
  delete promoted.collection;
  return saving(teams, promoted);
}

export function useWishlistedTeam(
  store: TeamStore,
  id: string
): Promise<SavedTeam> {
  return apply(store, (teams) => promote(teams, id));
}

function rejectWishlistCopy(saved: readonly SavedTeam[], latest: SavedTeam) {
  if (hasSetEdits(latest)) return;
  if (
    wishlistedCatalogEntries(saved, latest.original).some(
      (team) => team.id !== latest.id
    )
  )
    throw new SavedTeamError(
      'A copy of this team is already in Wishlist. Move or remove that copy first.'
    );
}

export function moveSavedTeamToWishlist(
  store: TeamStore,
  id: string,
  baseline: string
): Promise<SavedTeam> {
  return apply(store, (saved) => {
    const latest = saved.find((team) => team.id === id);
    if (
      !latest ||
      !isSavedTeam(latest) ||
      canonicalSnapshot({ name: latest.name, members: latest.members }) !==
        baseline
    )
      throw new SavedTeamError(
        'This team changed elsewhere. Reopen it before moving it.'
      );
    rejectWishlistCopy(saved, latest);
    const moved: SavedTeam = { ...latest, collection: 'wishlist' };
    delete moved.current;
    return saving(saved, moved);
  });
}

export function useCatalogTeam(
  store: TeamStore,
  team: Team
): Promise<SavedTeam> {
  return apply(store, (saved) => {
    const bookmarked = wishlistedCatalogEntries(saved, team);
    if (bookmarked.length > 1)
      throw new SavedTeamError(
        'Multiple copies are in Wishlist. Choose a copy in Wishlist.'
      );
    if (bookmarked[0]) return promote(saved, bookmarked[0].id);
    return saving(saved, newSavedTeam(team));
  });
}

export function removeWishlistedTeam(
  store: TeamStore,
  id: string
): Promise<readonly SavedTeam[]> {
  return store.update((saved) => {
    const entry = saved.find((team) => team.id === id);
    if (!entry) return null;
    if (entry.collection !== 'wishlist')
      throw new SavedTeamError(
        'This team is no longer in Wishlist. Refresh the list.'
      );
    return { teams: saved.filter((team) => team.id !== id) };
  });
}

export function removeSavedTeam(
  store: TeamStore,
  id: string
): Promise<readonly SavedTeam[]> {
  return store.update((saved) => {
    const entry = saved.find((team) => team.id === id);
    if (!entry) return null;
    if (entry.collection === 'wishlist')
      throw new SavedTeamError(
        'This team is no longer in Saved. Refresh the list.'
      );
    return { teams: saved.filter((team) => team.id !== id) };
  });
}

export function setTeamFavorite(
  store: TeamStore,
  id: string,
  favorite: boolean
): Promise<SavedTeam> {
  return apply(store, (teams) => {
    const entry = teams.find((team) => team.id === id);
    if (!entry || entry.collection === 'wishlist')
      throw new SavedTeamError(
        'This team is no longer in Saved. Refresh the list.'
      );
    const rest = { ...entry };
    delete rest.favorite;
    return saving(teams, favorite ? { ...rest, favorite: true } : rest);
  });
}

export function setCurrentTeam(
  store: TeamStore,
  id: string,
  current: boolean
): Promise<readonly SavedTeam[]> {
  return store.update((saved) => {
    const target = saved.find((team) => team.id === id);
    if (!target || !isSavedTeam(target))
      throw new SavedTeamError(
        'This team is no longer in Saved. Refresh the list.'
      );
    const format = savedFormat(target);
    const inFormat = (team: SavedTeam) =>
      isSavedTeam(team) && savedFormat(team) === format;
    if (!current && !saved.some((team) => inFormat(team) && team.current))
      return null;
    return {
      teams: saved.map((team) => {
        if (!inFormat(team)) return team;
        const next: SavedTeam = { ...team };
        delete next.current;
        return current && team.id === id ? { ...next, current: true } : next;
      }),
    };
  });
}

export const favoriteTeams = (
  teams: readonly SavedTeam[],
  format: BattleFormat
): SavedTeam[] => orderedSaved(teams, format).filter((team) => team.favorite);

export function liveSavedTeam(
  store: TeamStore,
  id: string,
  format?: BattleFormat
): SavedTeam | null {
  const latest = store.teams().find((team) => team.id === id);
  return latest &&
    isSavedTeam(latest) &&
    (format === undefined || savedFormat(latest) === format)
    ? latest
    : null;
}

export const savedOpenTeamKey = (format: BattleFormat) =>
  `champions-atlas:saved-open-team:v2:${format}`;

export function savedOpenTeam(
  storage: Pick<Storage, 'getItem'>,
  store: TeamStore,
  format: BattleFormat
): string | null {
  const id = storage.getItem(savedOpenTeamKey(format));
  return id && liveSavedTeam(store, id, format) ? id : null;
}
