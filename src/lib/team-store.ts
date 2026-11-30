import type { TeamDigest } from './team-digest.ts';
import { canonicalSnapshot } from './team-history.ts';
import {
  MAX_SAVED_TEAMS,
  assertUniqueTeamIds,
  parseSavedTeams,
  savedTeamsReadError,
  type SavedTeam,
} from './workbench.ts';

export class SavedTeamError extends Error {}

export const savedTeamsLimitError =
  'You have 2,000 saved teams, the most the app can hold. Remove a team before adding another.';

export interface TeamChange {
  teams: readonly SavedTeam[];
  base?: { owner: string; digests: TeamDigest[] | null };
}

export interface TeamStore {
  teams(): readonly SavedTeam[];
  update(
    plan: (
      teams: readonly SavedTeam[]
    ) => TeamChange | null | Promise<TeamChange | null>
  ): Promise<readonly SavedTeam[]>;
}

export interface SyncTeamStore extends TeamStore {
  base(owner: string): Promise<TeamDigest[] | null>;
  switchOwner(from: string, to: string): Promise<void>;
}

export interface TeamBackendWrite {
  put: SavedTeam[];
  remove: string[];
  order?: string[];
  base?: { owner: string; digests: TeamDigest[] | null };
}

export interface LegacyImport {
  teams: SavedTeam[];
  bases: { owner: string; digests: TeamDigest[] }[];
  stashes: { owner: string; teams: SavedTeam[] }[];
}

export interface TeamBackend {
  load(): Promise<unknown[]>;
  commit(write: TeamBackendWrite): Promise<void>;
  base(owner: string): Promise<TeamDigest[] | null>;
  switchOwner(from: string, to: string): Promise<unknown[]>;
  migrated(): Promise<boolean>;
  importAll(data: LegacyImport): Promise<void>;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export function createTeamStore(
  backend: TeamBackend
): SyncTeamStore & { load(): Promise<void> } {
  let current: readonly SavedTeam[] | null = null;
  let tail: Promise<unknown> = Promise.resolve();

  const ready = () => {
    if (!current) throw new Error(savedTeamsReadError);
    return current;
  };

  const queued = <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };

  const install = (records: unknown[]) => {
    current = null;
    const teams = parseSavedTeams(records);
    teams.forEach(deepFreeze);
    current = Object.freeze(teams);
    return teams;
  };

  return {
    teams: ready,
    base: (owner) => backend.base(owner),
    update: (plan) =>
      queued(async () => {
        const previous = ready();
        const change = await plan(previous);
        if (!change) return previous;
        const { teams, base } = change;
        if (teams.length > MAX_SAVED_TEAMS)
          throw new SavedTeamError(savedTeamsLimitError);
        assertUniqueTeamIds(teams);
        const before = new Map(previous.map((team) => [team.id, team]));
        const put: SavedTeam[] = [];
        const next = teams.map((team) => {
          const old = before.get(team.id);
          if (team === old) return team;
          const [parsed] = parseSavedTeams([JSON.parse(JSON.stringify(team))]);
          if (old && canonicalSnapshot(parsed) === canonicalSnapshot(old))
            return old;
          put.push(deepFreeze(parsed));
          return parsed;
        });
        const kept = new Set(next.map((team) => team.id));
        const remove = previous
          .filter((team) => !kept.has(team.id))
          .map((team) => team.id);
        const reordered =
          next.length !== previous.length ||
          next.some((team, index) => team.id !== previous[index].id);
        if (!put.length && !remove.length && !reordered && !base)
          return previous;
        await backend.commit({
          put,
          remove,
          order: reordered ? next.map((team) => team.id) : undefined,
          base,
        });
        current = Object.freeze(next);
        return current;
      }),
    switchOwner: (from, to) =>
      queued(async () => {
        ready();
        install(await backend.switchOwner(from, to));
      }),
    load: () =>
      queued(async () => {
        current = null;
        const records = await backend.load();
        const stale = install(records).filter(
          (team, index) =>
            JSON.stringify(team) !== JSON.stringify(records[index]) &&
            canonicalSnapshot(team) !== canonicalSnapshot(records[index])
        );
        if (!stale.length) return;
        try {
          await backend.commit({ put: stale, remove: [] });
        } catch {
          return;
        }
      }),
  };
}
