import type { TeamDigest } from './team-digest.ts';
import { importLegacyTeams } from './team-import.ts';
import {
  createTeamStore,
  type SyncTeamStore,
  type TeamBackend,
} from './team-store.ts';

const DB_NAME = 'champions-atlas-teams';

type StoreName = 'teams' | 'bases' | 'stashes' | 'meta';

let opened: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (opened) return opened;
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>();
  if (typeof indexedDB === 'undefined') {
    reject(new Error('IndexedDB is unavailable.'));
    return promise;
  }
  const request = indexedDB.open(DB_NAME, 1);
  opened = promise;
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('teams', { keyPath: 'id' });
    db.createObjectStore('bases');
    db.createObjectStore('stashes');
    db.createObjectStore('meta');
  };
  request.onsuccess = () => {
    request.result.onclose = () => {
      opened = null;
    };
    resolve(request.result);
  };
  request.onerror = () => {
    opened = null;
    reject(request.error ?? new Error('IndexedDB open failed.'));
  };
  return promise;
}

const result = <T>(request: IDBRequest<T>) => {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  request.onsuccess = () => resolve(request.result);
  request.onerror = () =>
    reject(request.error ?? new Error('IndexedDB read failed.'));
  return promise;
};

async function transact<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => T | Promise<T>
): Promise<T> {
  const db = await openDb();
  const tx = db.transaction(stores, mode);
  const { promise: done, resolve, reject } = Promise.withResolvers<void>();
  tx.oncomplete = () => resolve();
  tx.onabort = () =>
    reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  done.catch(() => undefined);
  try {
    const value = await work(tx);
    await done;
    return value;
  } catch (error) {
    try {
      tx.abort();
    } catch {}
    throw error;
  }
}

function inOrder(records: { id: string }[], order: unknown): unknown[] {
  const ids: unknown[] = Array.isArray(order) ? order : [];
  const rank = new Map(ids.map((id, index) => [id, index]));
  const rankOf = ({ id }: { id: string }) => rank.get(id) ?? ids.length;
  return records.sort((a, b) => rankOf(a) - rankOf(b));
}

const backend: TeamBackend = {
  load: () =>
    transact(['teams', 'meta'], 'readonly', async (tx) => {
      const [records, order] = await Promise.all([
        result(tx.objectStore('teams').getAll()),
        result(tx.objectStore('meta').get('order')),
      ]);
      return inOrder(records, order);
    }),
  commit: ({ put, remove, order, base }) =>
    transact(['teams', 'meta', 'bases'], 'readwrite', (tx) => {
      const teams = tx.objectStore('teams');
      put.forEach((team) => teams.put(team));
      remove.forEach((id) => teams.delete(id));
      if (order) tx.objectStore('meta').put(order, 'order');
      if (base?.digests) tx.objectStore('bases').put(base.digests, base.owner);
      else if (base) tx.objectStore('bases').delete(base.owner);
    }),
  base: (owner) =>
    transact(['bases'], 'readonly', async (tx) => {
      const digests: TeamDigest[] | undefined = await result(
        tx.objectStore('bases').get(owner)
      );
      return digests ?? null;
    }),
  switchOwner: (from, to) =>
    transact(['teams', 'meta', 'stashes'], 'readwrite', async (tx) => {
      const teams = tx.objectStore('teams');
      const meta = tx.objectStore('meta');
      const stashes = tx.objectStore('stashes');
      const [records, order, stash] = await Promise.all([
        result(teams.getAll()),
        result(meta.get('order')),
        result(stashes.get(to)),
      ]);
      const incoming: { id: string }[] = stash ?? [];
      stashes.put(inOrder(records, order), from);
      stashes.delete(to);
      teams.clear();
      incoming.forEach((team) => teams.put(team));
      meta.put(
        incoming.map((team) => team.id),
        'order'
      );
      return incoming;
    }),
  migrated: () =>
    transact(
      ['meta'],
      'readonly',
      async (tx) =>
        (await result(tx.objectStore('meta').get('migrated'))) === true
    ),
  importAll: ({ teams, bases, stashes }) =>
    transact(['teams', 'bases', 'stashes', 'meta'], 'readwrite', (tx) => {
      const records = tx.objectStore('teams');
      records.clear();
      teams.forEach((team) => records.put(team));
      const meta = tx.objectStore('meta');
      meta.put(
        teams.map((team) => team.id),
        'order'
      );
      meta.put(true, 'migrated');
      const baseStore = tx.objectStore('bases');
      bases.forEach(({ owner, digests }) => baseStore.put(digests, owner));
      const stashStore = tx.objectStore('stashes');
      stashes.forEach(({ owner, teams: list }) => stashStore.put(list, owner));
    }),
};

const store = createTeamStore(backend);

export const teamStore: SyncTeamStore = store;

let init: Promise<void> | null = null;

export function initTeamStore(): Promise<void> {
  init ??= (async () => {
    await importLegacyTeams(localStorage, backend);
    await store.load();
  })().catch((error) => {
    console.error(error);
  });
  return init;
}
