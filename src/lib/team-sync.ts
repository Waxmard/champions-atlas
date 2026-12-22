import { battleFormats } from './battle-format.ts';
import { orderedSaved } from './team-collections.ts';
import { digestTeams, type TeamDigest } from './team-digest.ts';
import {
  generateUUID,
  MAX_SAVED_TEAMS,
  orderKeyOf,
  type SavedTeam,
} from './workbench.ts';

export const TEAM_WRITE_LIMIT = 200;

export const cloudReadError =
  'Cloud saved teams could not be read. Existing data has been left untouched.';
const roomError =
  'Sync needs more room. Remove unneeded teams before retrying; existing data has been preserved.';
const idEncoder = new TextEncoder();
const metadataFields = [
  'wishlistOrder',
  'savedOrder',
  'current',
  'favorite',
] as const;

export type RemoteTeam = { id: string; team?: SavedTeam };

type Metadata = Pick<SavedTeam, 'collection' | (typeof metadataFields)[number]>;

function metadataMerged(
  selected: SavedTeam,
  l: Metadata | undefined,
  r: Metadata | undefined,
  b: Metadata | undefined
): SavedTeam {
  const key = orderKeyOf(selected);
  const merged = { ...selected };
  delete merged[key === 'wishlistOrder' ? 'savedOrder' : 'wishlistOrder'];
  if (l && r) {
    const take = (field: typeof key | 'current' | 'favorite') => {
      const value = b
        ? l[field] === b[field]
          ? r[field]
          : l[field]
        : (r[field] ?? l[field]);
      if (value === undefined) delete merged[field];
      else Object.assign(merged, { [field]: value });
    };
    if (orderKeyOf(l) === key && orderKeyOf(r) === key) take(key);
    take('current');
    take('favorite');
  }
  return metadataFields.every((field) => merged[field] === selected[field])
    ? selected
    : merged;
}

export function validateTeamIds(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_SAVED_TEAMS ||
    new Set(value).size !== value.length ||
    value.some(
      (id) =>
        typeof id !== 'string' ||
        !id ||
        idEncoder.encode(id).length > 1500 ||
        id.includes('/') ||
        id === '.' ||
        id === '..' ||
        /^__[\s\S]*__$/.test(id)
    )
  )
    throw new Error(cloudReadError);
  return value;
}

export function idsToFetch(
  ids: readonly string[],
  hashes: readonly string[] | null,
  base: readonly TeamDigest[] | null
): string[] {
  const stored = new Map(base?.map(({ id, full }) => [id, full]));
  return hashes === null
    ? [...ids]
    : ids.filter((id, index) => stored.get(id) !== hashes[index]);
}

export const sameDigestList = (
  a: readonly TeamDigest[],
  b: readonly TeamDigest[]
): boolean =>
  a.length === b.length &&
  a.every(
    ({ id, full }, index) => id === b[index].id && full === b[index].full
  );

export function sameTeamDigests(
  a: readonly TeamDigest[],
  b: readonly TeamDigest[]
): boolean {
  if (a.length !== b.length) return false;
  const full = new Map(a.map((digest) => [digest.id, digest.full]));
  return b.every((digest) => full.get(digest.id) === digest.full);
}

interface TeamWritePlan {
  writes: SavedTeam[];
  deletes: string[];
  cloud: TeamDigest[];
  pending: boolean;
}

export function planTeamWrites(
  held: readonly TeamDigest[],
  merged: readonly SavedTeam[],
  digests: readonly TeamDigest[],
  limit = TEAM_WRITE_LIMIT
): TeamWritePlan {
  const stored = new Map(held.map((digest) => [digest.id, digest]));
  const wanted = new Set(digests.map(({ id }) => id));
  const gone = held.filter(({ id }) => !wanted.has(id));
  const deletes = gone.slice(0, limit).map(({ id }) => id);
  const writes: SavedTeam[] = [];
  const cloud: TeamDigest[] = [];
  let budget = limit - deletes.length;
  let pending = deletes.length < gone.length;
  merged.forEach((team, index) => {
    const digest = digests[index];
    const old = stored.get(digest.id);
    if (old?.full === digest.full) cloud.push(digest);
    else if (budget > 0) {
      budget--;
      writes.push(team);
      cloud.push(digest);
    } else {
      pending = true;
      if (old) cloud.push(old);
    }
  });
  cloud.push(...gone.slice(deletes.length));
  return { writes, deletes, cloud, pending };
}

export async function mergeSavedTeams(
  base: readonly TeamDigest[] | null,
  local: readonly SavedTeam[],
  remote: readonly RemoteTeam[],
  recoveryIds: Map<string, string>,
  sent: ReadonlySet<string> = new Set()
): Promise<SavedTeam[]> {
  const bases = new Map(base?.map((digest) => [digest.id, digest]));
  const [localDigests, remoteDigests] = await Promise.all([
    digestTeams(local),
    digestTeams(remote.flatMap(({ team }) => team ?? [])),
  ]);
  const locals = new Map<string, { team: SavedTeam; digest: TeamDigest }>(
    local.map((team, index) => [team.id, { team, digest: localDigests[index] }])
  );
  const remotes = new Map<string, { team?: SavedTeam; digest: TeamDigest }>();
  let fetched = 0;
  for (const { id, team } of remote) {
    const digest = team ? remoteDigests[fetched++] : bases.get(id);
    if (!digest) throw new Error(cloudReadError);
    remotes.set(id, { team, digest });
  }
  const used = new Set([...bases.keys(), ...locals.keys(), ...remotes.keys()]);
  const recovered: SavedTeam[] = [];
  const result: SavedTeam[] = [];
  const recover = (team: SavedTeam, { content }: TeamDigest) => {
    let id = recoveryIds.get(content);
    if (!id) {
      do id = generateUUID();
      while (used.has(id));
      recoveryIds.set(content, id);
    }
    if (used.has(id))
      throw new Error(
        'Recovered saved team ID already exists. Existing data has been preserved.'
      );
    used.add(id);
    const copy = {
      ...team,
      id,
      name: `${team.name.slice(0, 50_000 - ' (recovered)'.length)} (recovered)`,
    };
    delete copy.current;
    recovered.push(copy);
  };
  const choose = (id: string): SavedTeam | undefined => {
    const l = locals.get(id);
    const r = remotes.get(id);
    const own = r && (l || base) && sent.has(r.digest.full);
    const b = own ? r.digest : bases.get(id);
    const localContent = l?.digest.content;
    const remoteContent = r?.digest.content;
    let selected: SavedTeam | undefined;
    if (localContent === remoteContent) selected = l?.team;
    else if (base === null && !b) {
      if (!l || !r) selected = l?.team ?? r?.team;
      else {
        recover(l.team, l.digest);
        selected = r.team;
      }
    } else if (localContent === b?.content) selected = r?.team;
    else if (remoteContent === b?.content) selected = l?.team;
    else {
      if (r?.team) recover(r.team, r.digest);
      selected = l?.team;
    }
    if (!selected) return;
    return metadataMerged(selected, l?.digest, r?.digest, b);
  };
  for (const id of remotes.keys()) {
    const selected = choose(id);
    if (selected) result.push(selected);
  }
  for (const id of locals.keys()) {
    if (remotes.has(id)) continue;
    const selected = choose(id);
    if (selected) result.push(selected);
  }
  if (result.length + recovered.length > MAX_SAVED_TEAMS)
    throw new Error(roomError);
  const merged = [...result, ...recovered];
  const currents = new Set(
    battleFormats.map(
      (format) => orderedSaved(merged, format).find((team) => team.current)?.id
    )
  );
  return merged.map((team) => {
    if (!team.current || currents.has(team.id)) return team;
    const rest = { ...team };
    delete rest.current;
    return rest;
  });
}
