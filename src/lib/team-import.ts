import { digestTeams } from './team-digest.ts';
import type { LegacyImport, TeamBackend } from './team-store.ts';
import { parseSavedTeams, type SavedTeam } from './workbench.ts';

export const legacyTeamsKey = 'champions-atlas:teams:v1';
const syncOwnerKey = 'champions-atlas:sync-owner:v2';
const syncRecordPrefix = 'champions-atlas:sync:v2:';

interface SyncRecord {
  key: string;
  owner: string;
  root: Record<string, unknown>;
  base: SavedTeam[] | null;
  local: SavedTeam[] | null;
}

function readRecord(
  storage: Storage,
  key: string,
  active: string | null
): SyncRecord | null {
  const owner = key.slice(syncRecordPrefix.length);
  try {
    const root: unknown = JSON.parse(storage.getItem(key) ?? '');
    if (!root || typeof root !== 'object' || Array.isArray(root)) return null;
    const fields = root as Record<string, unknown>;
    return {
      key,
      owner,
      root: fields,
      base: fields.base == null ? null : parseSavedTeams(fields.base),
      local:
        owner === active || fields.local == null
          ? null
          : parseSavedTeams(fields.local),
    };
  } catch {
    return null;
  }
}

export async function importLegacyTeams(
  storage: Storage,
  backend: TeamBackend
): Promise<void> {
  const migrated = await backend.migrated();
  const raw = storage.getItem(legacyTeamsKey);
  if (migrated && raw === null) return;
  const marker = storage.getItem(syncOwnerKey);
  const active = marker?.startsWith('switching:') ? null : marker;
  const records: SyncRecord[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    const record = key?.startsWith(syncRecordPrefix)
      ? readRecord(storage, key, active)
      : null;
    if (record) records.push(record);
  }
  if (!migrated) {
    const teams = raw === null ? [] : parseSavedTeams(JSON.parse(raw));
    const bases: LegacyImport['bases'] = [];
    const stashes: LegacyImport['stashes'] = [];
    for (const { owner, base, local } of records) {
      if (base) bases.push({ owner, digests: await digestTeams(base) });
      if (local) stashes.push({ owner, teams: local });
    }
    await backend.importAll({ teams, bases, stashes });
  }
  for (const { key, root } of records) {
    if (!('base' in root) && !('local' in root)) continue;
    const rest = { ...root };
    delete rest.base;
    delete rest.local;
    storage.setItem(key, JSON.stringify(rest));
  }
  storage.removeItem(legacyTeamsKey);
}
